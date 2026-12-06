-- Maintenance helper, scoped to this database session. No public RPC is installed.
CREATE OR REPLACE FUNCTION pg_temp.rehome_prebilling(p_deferral uuid,p_sources uuid[]) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE d tw_accounting_live_deferrals%ROWTYPE;s tw_accounting_journals%ROWTYPE;r record;
 plan jsonb;before_totals jsonb;after_totals jsonb;before_release jsonb;before_other jsonb;before_data jsonb;
 amount numeric;native numeric;total numeric:=0;native_total numeric:=0;bid uuid;count_sources integer;
BEGIN
 SELECT * INTO STRICT d FROM tw_accounting_live_deferrals WHERE id=p_deferral FOR UPDATE;
 IF d.release_journal_id IS NULL OR cardinality(p_sources)<>2 THEN RAISE EXCEPTION 'Expected two originals and one achievement';END IF;
 PERFORM 1 FROM tw_accounting_journals WHERE id=ANY(p_sources||ARRAY[d.journal_id,d.release_journal_id]) ORDER BY id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM tw_accounting_journals WHERE id=ANY(p_sources||ARRAY[d.journal_id,d.release_journal_id]) AND (status<>'posted' OR control_locked)) THEN RAISE EXCEPTION 'Repair requires posted unlocked journals';END IF;
 IF EXISTS(SELECT 1 FROM tw_accounting_journals WHERE reversal_of=ANY(p_sources||ARRAY[d.journal_id,d.release_journal_id])) THEN RAISE EXCEPTION 'Reversal needs review';END IF;
 IF EXISTS(SELECT 1 FROM tw_accounting_pending_deferral_edits WHERE deferral_id=d.id) OR EXISTS(SELECT 1 FROM tw_accounting_invoice_bases WHERE journal_id=ANY(p_sources)) THEN RAISE EXCEPTION 'Already converted or pending';END IF;
 IF EXISTS(SELECT 1 FROM unnest(d.source_line_ids) x WHERE NOT(split_part(x,':',1)::uuid=ANY(p_sources))) THEN RAISE EXCEPTION 'Unexpected source';END IF;
 SELECT count(DISTINCT split_part(x,':',1)) INTO count_sources FROM unnest(d.source_line_ids) x;
 IF count_sources<>2 THEN RAISE EXCEPTION 'Missing source';END IF;
 IF (SELECT count(*) FROM tw_accounting_deferral_movements WHERE deferral_id=d.id)<>1 OR NOT EXISTS(SELECT 1 FROM tw_accounting_deferral_movements WHERE deferral_id=d.id AND journal_id=d.release_journal_id AND kind='recognition') THEN RAISE EXCEPTION 'Unexpected achievement history';END IF;
 SELECT jsonb_agg(to_jsonb(x) ORDER BY line_number) INTO before_release FROM tw_accounting_journal_lines x WHERE journal_id=d.release_journal_id;
 SELECT jsonb_agg(to_jsonb(x) ORDER BY line_number) INTO before_other FROM tw_accounting_journal_lines x WHERE journal_id=d.journal_id AND line_number NOT IN(d.pnl_line_number,d.counter_line_number);
 SELECT jsonb_agg(to_jsonb(x) ORDER BY account_code) INTO before_totals FROM (
 SELECT account_code,sum(debit-credit) local,sum(foreign_debit-foreign_credit) native FROM tw_accounting_journal_lines WHERE journal_id=ANY(p_sources||ARRAY[d.journal_id,d.release_journal_id]) GROUP BY account_code) x;
 SELECT jsonb_build_object('deferral',to_jsonb(d),'journals',(SELECT jsonb_agg(to_jsonb(j)) FROM tw_accounting_journals j WHERE id=ANY(p_sources||ARRAY[d.journal_id,d.release_journal_id])),
 'lines',(SELECT jsonb_agg(to_jsonb(l) ORDER BY journal_id,line_number) FROM tw_accounting_journal_lines l WHERE journal_id=ANY(p_sources||ARRAY[d.journal_id,d.release_journal_id])),
 'movements',(SELECT jsonb_agg(to_jsonb(m)) FROM tw_accounting_deferral_movements m WHERE deferral_id=d.id)) INTO before_data;
 FOR s IN SELECT * FROM tw_accounting_journals WHERE id=ANY(p_sources) ORDER BY id LOOP
  IF s.source_invoice_id IS NULL OR s.company_id<>d.company_id THEN RAISE EXCEPTION 'Source company mismatch';END IF;
  SELECT sum(credit),sum(foreign_credit) INTO amount,native FROM tw_accounting_journal_lines WHERE journal_id=s.id AND journal_id::text||':'||line_number=ANY(d.source_line_ids) AND account_code='411001' AND debit=0;
  IF amount IS NULL OR amount<=0 OR native<=0 THEN RAISE EXCEPTION 'Missing original revenue';END IF;
  total:=total+amount;native_total:=native_total+native;
  INSERT INTO tw_accounting_invoice_bases(journal_id,invoice_id,company_id,original_plan,current_plan) VALUES(s.id,s.source_invoice_id,s.company_id,'{"preservedVatAccount":"231001"}','{}');
  -- Existing posted amounts, not today's live flags, freeze first-post classification.
  FOR r IN SELECT a.id assignment,sum(l.credit) amount,sum(l.foreign_credit) native FROM tw_accounting_journal_lines l
   JOIN campaign_lines a ON l.description LIKE a.document_number||'%' AND EXISTS(SELECT 1 FROM invoice_line_items i WHERE i.invoice_id=s.source_invoice_id AND i.campaign_line_id=a.id)
   WHERE l.journal_id=s.id AND l.account_code='411001' GROUP BY a.id LOOP
   INSERT INTO tw_accounting_invoice_basis_lines(journal_id,assignment_id,component,revenue_account,deferred,original_amount,original_native,current_amount,current_native)
   VALUES(s.id,r.assignment,'assignment_revenue','411001',r.assignment=d.assignment_id,r.amount,r.native,r.amount,r.native) RETURNING id INTO bid;
   IF r.assignment=d.assignment_id THEN
    IF (r.amount,r.native) IS DISTINCT FROM (amount,native) THEN RAISE EXCEPTION 'Assignment source does not reconcile';END IF;
    INSERT INTO tw_accounting_invoice_basis_movements(source_journal_id,basis_line_id,journal_id,kind,amount,foreign_amount,request_id,created_by)
    VALUES(s.id,bid,d.release_journal_id,'recognition',amount,native,d.release_journal_id,auth.uid());
   END IF;
  END LOOP;
  IF (SELECT sum(current_amount) FROM tw_accounting_invoice_basis_lines WHERE journal_id=s.id) IS DISTINCT FROM (SELECT sum(credit) FROM tw_accounting_journal_lines WHERE journal_id=s.id AND account_code='411001') THEN RAISE EXCEPTION 'Unmapped original revenue';END IF;
  plan:=tw_accounting_invoice_mapping_preview(s.source_invoice_id,s.company_id,'121001','411001',tw_accounting_media_mapping(s.company_id,'output_vat')->>'account');
  IF plan->>'mixedPrebilling' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Mixed plan unavailable';END IF;
  IF (SELECT sum((x->>'debit')::numeric) FROM jsonb_array_elements(plan->'lines') x) IS DISTINCT FROM (SELECT sum(debit) FROM tw_accounting_journal_lines WHERE journal_id=s.id)
   OR (SELECT sum((x->>'credit')::numeric) FROM jsonb_array_elements(plan->'lines') x WHERE x->>'account'='231001') IS DISTINCT FROM (SELECT sum(credit) FROM tw_accounting_journal_lines WHERE journal_id=s.id AND account_code='231001') THEN RAISE EXCEPTION 'Repost receivable or VAT differs';END IF;
  IF EXISTS(SELECT 1 FROM tw_accounting_invoice_basis_lines b FULL JOIN (
   SELECT (x->>'assignment')::uuid assignment,sum((x->>'credit')::numeric) amount,sum((x->>'foreignCredit')::numeric) native FROM jsonb_array_elements(plan->'lines') x WHERE x->>'component'='assignment_revenue' GROUP BY x->>'assignment'
  ) p ON p.assignment=b.assignment_id WHERE (b.journal_id=s.id OR b.journal_id IS NULL) AND (b.current_amount,b.current_native) IS DISTINCT FROM (p.amount,p.native)) THEN RAISE EXCEPTION 'Repost plan differs from posted assignment amounts';END IF;
  UPDATE tw_accounting_invoice_bases SET original_plan=plan,current_plan=plan WHERE journal_id=s.id;
  UPDATE tw_accounting_journal_lines SET account_code='221001',account_name=(SELECT name FROM tw_accounting_accounts WHERE company_id=s.company_id AND code='221001'),auxiliary_id=NULL,
   description=(SELECT x->>'description' FROM jsonb_array_elements(plan->'lines') x WHERE x->>'assignment'=d.assignment_id::text AND x->>'account'='221001' LIMIT 1)
  WHERE journal_id=s.id AND journal_id::text||':'||line_number=ANY(d.source_line_ids);
  UPDATE tw_accounting_journals SET version=version+1 WHERE id=s.id;
 END LOOP;
 IF (total,native_total) IS DISTINCT FROM (SELECT ROW(debit,foreign_debit) FROM tw_accounting_journal_lines WHERE journal_id=d.journal_id AND line_number=d.pnl_line_number AND account_code='411001') THEN RAISE EXCEPTION 'Offset total mismatch';END IF;
 IF (total,native_total) IS DISTINCT FROM (SELECT ROW(sum(credit),sum(foreign_credit)) FROM tw_accounting_journal_lines WHERE journal_id=d.release_journal_id AND account_code='411001') THEN RAISE EXCEPTION 'Achievement total mismatch';END IF;
 DELETE FROM tw_accounting_deferral_movements WHERE deferral_id=d.id;
 DELETE FROM tw_accounting_live_deferrals WHERE id=d.id;
 DELETE FROM tw_accounting_journal_lines WHERE journal_id=d.journal_id AND line_number IN(d.pnl_line_number,d.counter_line_number);
 UPDATE tw_accounting_journals SET version=version+1,posting_mapping=jsonb_set(posting_mapping,'{items}',(SELECT coalesce(jsonb_agg(x),'[]') FROM jsonb_array_elements(posting_mapping->'items') x WHERE x->>'assignment'<>d.assignment_id::text)) WHERE id=d.journal_id;
 UPDATE tw_accounting_journals SET version=version+1,posting_mapping=(posting_mapping-'deferralJournal')||jsonb_build_object('sourceJournals',p_sources,'basis','mixed_original_invoice_prebilling') WHERE id=d.release_journal_id;
 IF before_release IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(x) ORDER BY line_number) FROM tw_accounting_journal_lines x WHERE journal_id=d.release_journal_id) OR before_other IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(x) ORDER BY line_number) FROM tw_accounting_journal_lines x WHERE journal_id=d.journal_id) THEN RAISE EXCEPTION 'Achievement or unrelated offset lines changed';END IF;
 IF EXISTS(SELECT journal_id FROM tw_accounting_journal_lines WHERE journal_id=ANY(p_sources||ARRAY[d.journal_id,d.release_journal_id]) GROUP BY journal_id HAVING sum(debit-credit)<>0 OR sum(foreign_debit-foreign_credit)<>0) THEN RAISE EXCEPTION 'Unbalanced repair';END IF;
 SELECT jsonb_agg(to_jsonb(x) ORDER BY account_code) INTO after_totals FROM (
 SELECT account_code,sum(debit-credit) local,sum(foreign_debit-foreign_credit) native FROM tw_accounting_journal_lines WHERE journal_id=ANY(p_sources||ARRAY[d.journal_id,d.release_journal_id]) GROUP BY account_code) x;
 IF before_totals IS DISTINCT FROM after_totals THEN RAISE EXCEPTION 'Ledger balances changed';END IF;
 INSERT INTO tw_accounting_audit(actor_id,table_name,operation,before_data,after_data) VALUES(auth.uid(),'tw_accounting_journals','REBILL_CLASSIFY',before_data,jsonb_build_object('reason','User-authorized repair: mixed original invoices; remove duplicate offset; preserve achievement','sources',p_sources,'offset',d.journal_id,'achievement',d.release_journal_id,'balances',after_totals));
END $$;
