BEGIN;
-- Prior received-invoice adjustments retain their own JV numbers and history.
-- Offset them inside the rebuilt original JV before reactivating them, so the
-- whole cost chain equals the revised cost exactly once.
CREATE FUNCTION public.tw_accounting_restore_cost_adjustments(p_cost uuid,p_journal uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c tw_accounting_cost_invoices%ROWTYPE;r record;n integer;t jsonb;
BEGIN
 IF NOT tw_accounting_can_manage() THEN RAISE EXCEPTION 'Accounting management required' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT c FROM tw_accounting_cost_invoices WHERE id=p_cost FOR UPDATE;
 IF EXISTS(SELECT 1 FROM tw_accounting_journals j WHERE j.company_id=c.company_id AND j.reference=c.number AND j.automatic_source='cost_adjustment' AND j.status='pending' AND
  (j.control_locked OR EXISTS(SELECT 1 FROM tw_accounting_journals reversal WHERE reversal.reversal_of=j.id) OR NOT EXISTS(SELECT 1 FROM tw_accounting_years y JOIN tw_accounting_periods p ON p.year_id=y.id WHERE y.company_id=j.company_id AND j.entry_date BETWEEN p.start_date AND p.end_date AND NOT p.is_closed))) THEN RAISE EXCEPTION 'Reopen the adjustment period and resolve locks or reversals before reposting'; END IF;
 SELECT coalesce(max(line_number),0) INTO n FROM tw_accounting_journal_lines WHERE journal_id=p_journal;
 FOR r IN SELECT l.*,j.voucher_number FROM tw_accounting_journals j JOIN tw_accounting_journal_lines l ON l.journal_id=j.id
 WHERE j.company_id=c.company_id AND j.reference=c.number AND j.automatic_source='cost_adjustment' AND j.status='pending' ORDER BY j.id,l.line_number LOOP
  n:=n+1;
  IF n>200 THEN RAISE EXCEPTION 'Too many historical adjustment lines; review this cost before reposting'; END IF;
  t:=to_jsonb(r)||jsonb_build_object('journal_id',p_journal,'line_number',n,'entered_side',NULL,'entered_amount',NULL,
   'description',left('Revised cost / retain adjustment '||r.voucher_number,500),'debit',r.credit,'credit',r.debit,'foreign_debit',r.foreign_credit,'foreign_credit',r.foreign_debit);
  INSERT INTO tw_accounting_journal_lines SELECT (jsonb_populate_record(NULL::tw_accounting_journal_lines,t)).*;
 END LOOP;
 UPDATE tw_accounting_journals SET status='posted',posted_by=auth.uid(),posted_at=now(),version=version+1
 WHERE company_id=c.company_id AND reference=c.number AND automatic_source='cost_adjustment' AND status='pending';
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_restore_cost_adjustments(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Paid cash is independent of the document correction. Keep its allocations;
-- the repost validation below prevents reducing the payable below settled cash.
DO $$ DECLARE b text;needle text;n text; BEGIN
 b:=pg_get_functiondef('tw_accounting_cost_unpost(uuid,uuid,integer,text)'::regprocedure);
 needle:='IF EXISTS(SELECT 1 FROM tw_accounting_settlement_lines l JOIN tw_accounting_settlements s ON s.id=l.settlement_id WHERE l.cost_id=c.id AND s.status=''posted'') THEN RAISE EXCEPTION ''Reverse allocated vendor payments before unposting'';END IF;';
 IF position(needle IN b)=0 THEN RAISE EXCEPTION 'Unexpected cost unpost guard'; END IF;
 b:=replace(b,needle,'');
 b:=replace(b,'IF length(trim(coalesce(p_reason',E'IF EXISTS(SELECT 1 FROM tw_accounting_journals x WHERE x.company_id=p_company AND x.reference=c.number AND x.automatic_source=''cost_adjustment'' AND x.status=''posted'' AND NOT EXISTS(SELECT 1 FROM tw_accounting_years y JOIN tw_accounting_periods p ON p.year_id=y.id WHERE y.company_id=x.company_id AND x.entry_date BETWEEN p.start_date AND p.end_date AND NOT p.is_closed)) THEN RAISE EXCEPTION ''The cost adjustment period is closed. Reopen it before unposting.''; END IF;\n IF length(trim(coalesce(p_reason');
 b:=replace(b,' RETURN j.id;',E' UPDATE tw_accounting_media_postings SET status=''pending'',version=version+1 WHERE cost_id=c.id;\n RETURN j.id;');
 -- The actual return in older deployments is c.journal_id.
 b:=replace(b,' RETURN c.journal_id;',E' UPDATE tw_accounting_media_postings SET status=''pending'',version=version+1 WHERE cost_id=c.id;\n RETURN c.journal_id;');
 EXECUTE b;
 b:=pg_get_functiondef('tw_accounting_cost_reconcile(uuid,uuid,integer,date,text,date,numeric,numeric,text,text)'::regprocedure);
 b:=replace(b,'p_date:=(now()',E'IF NOT EXISTS(SELECT 1 FROM tw_accounting_journals j WHERE j.id=c.journal_id AND j.status=''posted'' AND NOT j.control_locked AND NOT EXISTS(SELECT 1 FROM tw_accounting_journals r WHERE r.reversal_of=j.id)) THEN RAISE EXCEPTION ''Original cost JV must be posted, unlocked and not reversed before receiving an invoice''; END IF;\n p_date:=(now()');
 EXECUTE b;
 FOREACH n IN ARRAY ARRAY['tw_accounting_cost_save(jsonb)','tw_accounting_cost_post(uuid,uuid,integer,numeric)'] LOOP
  b:=pg_get_functiondef(n::regprocedure);
  b:=regexp_replace(b,'IF EXISTS\(SELECT 1 FROM tw_accounting_media_postings b WHERE b.cost_id=.*?RAISE EXCEPTION ''Use the linked Media supplier invoice for corrections'';END IF; ','','s');
  IF n LIKE 'tw_accounting_cost_post%' THEN
   b:=replace(b,'PERFORM tw_accounting_clear_cost_accrual(c.id,j,c.net);','PERFORM tw_accounting_clear_cost_accrual(c.id,j,c.net); PERFORM tw_accounting_restore_cost_adjustments(c.id,j);');
   b:=replace(b,'bn:=round(c.net*rate,2);',E'IF EXISTS(SELECT 1 FROM tw_accounting_settlement_lines l JOIN tw_accounting_settlements s ON s.id=l.settlement_id WHERE l.cost_id=c.id AND s.status=''posted'' GROUP BY l.cost_id HAVING sum(l.amount)>c.net+c.tax OR sum(l.base_amount)>round(c.net*rate,2)+round(c.tax*rate,2)) THEN RAISE EXCEPTION ''Revised cost is below its existing payment allocations''; END IF;\n bn:=round(c.net*rate,2);');
   b:=replace(b,' RETURN j;',E' IF nullif(current_setting(''tw.media_posting_write'',true),'''') IS NULL THEN PERFORM tw_accounting_sync_supplier_cost(p_id); END IF;\n RETURN j;');
  ELSE
   b:=replace(b,'SELECT * INTO v FROM influencers',E'IF c.supplier_number IS NOT NULL AND nullif(trim(p_value->>''supplierNumber''),'''') IS NULL THEN RAISE EXCEPTION ''A received supplier invoice cannot be changed back to an internal cost. Correct its number, date and amounts instead.''; END IF;\n SELECT * INTO v FROM influencers');
   b:=replace(b,'SELECT * INTO v FROM influencers',E'IF c.id IS NOT NULL AND c.journal_id IS NOT NULL AND (c.vendor_id IS DISTINCT FROM (p_value->>''vendor'')::uuid OR c.currency IS DISTINCT FROM p_value->>''currency'' OR c.assignment_line_id IS DISTINCT FROM nullif(p_value->>''assignment'','''')::uuid) THEN RAISE EXCEPTION ''Keep the original vendor, currency and assignment when revising a posted cost''; END IF;\n SELECT * INTO v FROM influencers');
  END IF;
  EXECUTE b;
 END LOOP;
END $$;
NOTIFY pgrst,'reload schema';
GRANT EXECUTE ON FUNCTION public.tw_accounting_cost_unpost(uuid,uuid,integer,text) TO authenticated;
COMMIT;
