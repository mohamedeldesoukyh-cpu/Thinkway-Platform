BEGIN;
-- The cancellation is operational immediately; its Accounting reversal is
-- committed atomically with the manually generated replacement's posting.
CREATE TABLE public.media_invoice_cancellations (
 invoice_id uuid PRIMARY KEY REFERENCES invoices(id),
 company_id uuid NOT NULL REFERENCES tw_accounting_companies(id),
 journal_id uuid NOT NULL UNIQUE REFERENCES tw_accounting_journals(id),
 line_ids uuid[] NOT NULL CHECK(cardinality(line_ids)>0),
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 3 AND 500),
 actor_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 invoice_snapshot jsonb NOT NULL, journal_lines_snapshot jsonb NOT NULL,
 replacement_invoice_id uuid REFERENCES invoices(id),
 reversal_id uuid UNIQUE REFERENCES tw_accounting_journals(id),
 completed_at timestamptz
);
ALTER TABLE media_invoice_cancellations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON media_invoice_cancellations FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON media_invoice_cancellations TO authenticated;
CREATE POLICY media_cancellation_read ON media_invoice_cancellations FOR SELECT TO authenticated
 USING(tw_accounting_media_invoice_access(invoice_id,false));

CREATE FUNCTION public.media_cancel_invoice(p_invoice uuid,p_version integer,p_reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i invoices%ROWTYPE; s tw_accounting_invoice_submissions%ROWTYPE; ids uuid[]; campaign uuid; line uuid;
BEGIN
 IF NOT tw_accounting_invoice_correction_allowed(p_invoice) THEN
  RAISE EXCEPTION 'Unpost this invoice in Post to Accounting first. Finance correction permission and verified MFA are required.';
 END IF;
 FOR campaign IN SELECT * FROM media_source_campaigns('client_invoice',p_invoice) ORDER BY 1 LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended('campaign-accounting:'||campaign::text,0));
 END LOOP;
 SELECT * INTO i FROM invoices WHERE id=p_invoice FOR UPDATE;
 SELECT * INTO s FROM tw_accounting_invoice_submissions WHERE invoice_id=p_invoice FOR UPDATE;
 IF i.version_number<>p_version THEN RAISE EXCEPTION 'Invoice changed. Reload before cancelling.' USING ERRCODE='40001'; END IF;
 IF i.amount_paid<>0 OR EXISTS(SELECT 1 FROM payments WHERE invoice_id=p_invoice)
 OR EXISTS(SELECT 1 FROM tw_accounting_receipts WHERE invoice_id=p_invoice) THEN
  RAISE EXCEPTION 'An invoice with recorded receipts cannot be cancelled. Receipts and cash/bank JVs must remain unchanged.';
 END IF;
 IF length(trim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'Enter a cancellation reason (3–500 characters).'; END IF;
 IF i.regeneration_status<>'active' THEN RAISE EXCEPTION 'Finish or restore the invoice regeneration before cancelling.'; END IF;
 SELECT array_agg(DISTINCT campaign_line_id) INTO ids FROM invoice_line_items_operational WHERE invoice_id=p_invoice AND campaign_line_id IS NOT NULL;
 IF coalesce(cardinality(ids),0)=0 THEN RAISE EXCEPTION 'Invoice has no verified assignment linkage. Cancellation cannot release unknown scope.'; END IF;
 FOREACH line IN ARRAY ids LOOP
  IF assignment_accounting_is_posted(line) THEN RAISE EXCEPTION 'Unpost all related campaign documents before cancelling.'; END IF;
 END LOOP;
 PERFORM 1 FROM tw_accounting_journals WHERE id=s.journal_id AND status='pending' AND NOT control_locked FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'The original invoice JV must be pending and unlocked.'; END IF;
 IF EXISTS(SELECT 1 FROM tw_accounting_journals WHERE reversal_of=s.journal_id) THEN RAISE EXCEPTION 'This invoice JV already has a reversal.'; END IF;
 INSERT INTO media_invoice_cancellations(invoice_id,company_id,journal_id,line_ids,reason,actor_id,invoice_snapshot,journal_lines_snapshot)
 SELECT i.id,s.company_id,s.journal_id,ids,trim(p_reason),auth.uid(),to_jsonb(i),jsonb_agg(to_jsonb(l) ORDER BY l.line_number)
 FROM tw_accounting_journal_lines l WHERE l.journal_id=s.journal_id;
 UPDATE invoices SET status='void',is_operational_locked=false,version_number=version_number+1 WHERE id=p_invoice;
 -- Keep the original invoice/items as history. Only its operational locks and
 -- contribution to active billing coverage are released.
 UPDATE assignment_post_schedule p SET
  invoiced_amount=coalesce((SELECT sum(x.revenue_before_vat) FROM invoice_line_items_operational x JOIN invoices v ON v.id=x.invoice_id WHERE x.assignment_post_schedule_id=p.id AND v.status::text<>'void'),0),
  invoice_line_item_id=CASE WHEN invoice_line_item_id IN(SELECT id FROM invoice_line_items WHERE invoice_id=p_invoice) THEN NULL ELSE invoice_line_item_id END,
  locked_at=NULL
 WHERE campaign_line_id=ANY(ids);
 UPDATE assignment_post_schedule SET remaining_amount=greatest(0,billable_amount-invoiced_amount),billing_status=CASE WHEN invoiced_amount=0 THEN 'ready_to_invoice' WHEN invoiced_amount<billable_amount THEN 'partially_invoiced' ELSE 'invoiced' END WHERE campaign_line_id=ANY(ids);
 UPDATE assignment_deliverables d SET
  invoiced_amount=coalesce((SELECT sum(x.revenue_before_vat) FROM invoice_line_items_operational x JOIN invoices v ON v.id=x.invoice_id WHERE (x.assignment_deliverable_id=d.id OR x.assignment_post_schedule_id IN(SELECT id FROM assignment_post_schedule WHERE assignment_deliverable_id=d.id)) AND v.status::text<>'void'),0),
  invoice_line_item_id=CASE WHEN invoice_line_item_id IN(SELECT id FROM invoice_line_items WHERE invoice_id=p_invoice) THEN NULL ELSE invoice_line_item_id END,
  locked_at=NULL
 WHERE campaign_line_id=ANY(ids);
 UPDATE assignment_deliverables SET billing_status=(CASE WHEN invoiced_amount=0 THEN 'ready_to_invoice' WHEN invoiced_amount<billable_amount THEN 'partially_invoiced' ELSE 'invoiced' END)::assignment_deliverable_billing_status WHERE campaign_line_id=ANY(ids);
 UPDATE campaign_lines l SET invoice_id=CASE WHEN invoice_id=p_invoice THEN NULL ELSE invoice_id END,
  revenue_locked=false,vat_locked=false,
  billing_status=CASE WHEN EXISTS(SELECT 1 FROM invoice_line_items_operational x JOIN invoices v ON v.id=x.invoice_id WHERE x.campaign_line_id=l.id AND v.status::text<>'void') THEN 'partially_invoiced'::campaign_line_billing_status ELSE 'moved_to_billing'::campaign_line_billing_status END
 WHERE id=ANY(ids);
 UPDATE finance_documents SET status='void',updated_at=now() WHERE source_table='invoices' AND source_id=p_invoice;
 RETURN p_invoice;
END $$;
REVOKE ALL ON FUNCTION media_cancel_invoice(uuid,integer,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION media_cancel_invoice(uuid,integer,text) TO authenticated;

-- An unforgeable cancellation row is written only by the checked RPC. It permits
-- the status transition, never edits to the invoice's monetary snapshot.
DO $$ DECLARE body text; needle text; BEGIN
 SELECT pg_get_functiondef('tw_accounting_guard_source_invoice()'::regprocedure) INTO body;
 needle:='IF NOT reversed AND ((NEW.status::text=''void''';
 IF strpos(body,needle)=0 THEN RAISE EXCEPTION 'Source cancellation guard changed'; END IF;
 body:=replace(body,needle,'IF NOT reversed AND NOT (s.status=''pending'' AND EXISTS(SELECT 1 FROM media_invoice_cancellations c WHERE c.invoice_id=OLD.id AND c.journal_id=s.journal_id AND c.actor_id=auth.uid() AND c.reversal_id IS NULL)) AND ((NEW.status::text=''void''');
 EXECUTE body;
END $$;

DO $$ DECLARE body text; BEGIN
 SELECT pg_get_functiondef('tw_accounting_guard_source_invoice()'::regprocedure) INTO body;
 body:=replace(body,'IF tw_accounting_invoice_snapshot(NEW) IS DISTINCT FROM tw_accounting_invoice_snapshot(OLD)', $patch$
 IF s.status='pending' AND OLD.status::text<>'void' AND NEW.status::text='void'
 AND NEW.version_number=OLD.version_number+1
 AND (to_jsonb(NEW)-ARRAY['status','is_operational_locked','version_number','updated_at','collection_status'])=(to_jsonb(OLD)-ARRAY['status','is_operational_locked','version_number','updated_at','collection_status'])
 AND EXISTS(SELECT 1 FROM media_invoice_cancellations c WHERE c.invoice_id=OLD.id AND c.journal_id=s.journal_id AND c.actor_id=auth.uid() AND c.reversal_id IS NULL) THEN RETURN NEW; END IF;
 IF tw_accounting_invoice_snapshot(NEW) IS DISTINCT FROM tw_accounting_invoice_snapshot(OLD)$patch$);
 EXECUTE body;
END $$;

CREATE FUNCTION public.media_finish_invoice_cancellations(p_invoice uuid,p_company uuid,p_date date) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE ids uuid[]; c media_invoice_cancellations%ROWTYPE; oldi invoices%ROWTYPE; newi invoices%ROWTYPE; j tw_accounting_journals%ROWTYPE; reverse_id uuid;
BEGIN
 IF NOT tw_accounting_can_manage() OR NOT tw_accounting_media_invoice_access(p_invoice,true) THEN RAISE EXCEPTION 'Posting access required'; END IF;
 SELECT * INTO newi FROM invoices WHERE id=p_invoice FOR UPDATE;
 SELECT array_agg(DISTINCT campaign_line_id) INTO ids FROM invoice_line_items_operational WHERE invoice_id=p_invoice AND campaign_line_id IS NOT NULL;
 FOR c IN SELECT * FROM media_invoice_cancellations WHERE line_ids && ids AND reversal_id IS NULL ORDER BY invoice_id FOR UPDATE LOOP
  SELECT * INTO oldi FROM invoices WHERE id=c.invoice_id FOR UPDATE;
  IF c.company_id<>p_company OR oldi.client_id<>newi.client_id OR oldi.currency<>newi.currency OR NOT c.line_ids<@ids THEN
   RAISE EXCEPTION 'The replacement must include every cancelled assignment, using the same client, currency and Accounting company.';
  END IF;
  IF oldi.status::text<>'void' OR oldi.amount_paid<>0 OR EXISTS(SELECT 1 FROM payments WHERE invoice_id=oldi.id) THEN RAISE EXCEPTION 'Cancelled invoice changed or has receipts. Reload and review.'; END IF;
  SELECT * INTO j FROM tw_accounting_journals WHERE id=c.journal_id FOR UPDATE;
  IF j.status<>'pending' OR j.control_locked OR j.source_payment_id IS NOT NULL THEN RAISE EXCEPTION 'Cancelled invoice JV must remain pending and unlocked.'; END IF;
  IF (SELECT jsonb_agg(to_jsonb(l) ORDER BY l.line_number) FROM tw_accounting_journal_lines l WHERE l.journal_id=j.id) IS DISTINCT FROM c.journal_lines_snapshot THEN RAISE EXCEPTION 'Cancelled JV contents changed. Review before replacement.'; END IF;
  IF NOT EXISTS(SELECT 1 FROM tw_accounting_periods p JOIN tw_accounting_years y ON y.id=p.year_id WHERE y.company_id=p_company AND j.entry_date BETWEEN p.start_date AND p.end_date AND NOT p.is_closed) THEN RAISE EXCEPTION 'The original JV period must be open to restore it.'; END IF;
  IF EXISTS(SELECT 1 FROM tw_accounting_cost_accruals a JOIN tw_accounting_accrual_clearings x ON x.accrual_id=a.id JOIN tw_accounting_journals cj ON cj.id=x.journal_id WHERE a.invoice_id=oldi.id AND cj.status='posted') THEN RAISE EXCEPTION 'Unpost linked cost invoices before replacing this invoice.'; END IF;
  UPDATE tw_accounting_journals SET status='posted',version=version+1,updated_at=now() WHERE id=j.id;
  reverse_id:=gen_random_uuid();
  -- Same balanced original lines, with debits/credits exchanged. Use the normal
  -- reversal posting validation and numbering; never touch receipt journals.
  INSERT INTO tw_accounting_journals(id,company_id,entry_date,reference,memo,reversal_of,reversal_reason,created_by,entry_kind,workflow,source_invoice_id,transaction_currency,exchange_rate,exchange_rate_date)
  VALUES(reverse_id,p_company,greatest(p_date,j.entry_date),j.voucher_number,'Cancelled invoice: '||c.reason,j.id,c.reason,auth.uid(),j.entry_kind,'general',oldi.id,j.transaction_currency,j.exchange_rate,j.exchange_rate_date);
  INSERT INTO tw_accounting_journal_lines(journal_id,line_number,company_id,account_code,account_name,description,debit,credit,client_id,client_code,vendor_id,vendor_code,foreign_debit,foreign_credit,line_currency,line_rate,parent_account,auxiliary_id)
  SELECT reverse_id,line_number,company_id,account_code,account_name,description,credit,debit,client_id,client_code,vendor_id,vendor_code,foreign_credit,foreign_debit,line_currency,line_rate,parent_account,auxiliary_id FROM tw_accounting_journal_lines WHERE journal_id=j.id;
  PERFORM tw_accounting_post_journal(reverse_id,p_company,1);
  UPDATE tw_accounting_invoice_submissions SET status='posted',version=version+1 WHERE invoice_id=oldi.id;
  UPDATE media_invoice_cancellations SET replacement_invoice_id=p_invoice,reversal_id=reverse_id,completed_at=now() WHERE invoice_id=oldi.id;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION media_finish_invoice_cancellations(uuid,uuid,date) FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE body text; needle text; f record; BEGIN
 SELECT pg_get_functiondef('tw_accounting_media_post(uuid,text,uuid,text)'::regprocedure) INTO body;
 needle:='PERFORM tw_accounting_submit_invoice(p_id,p_company);';
 IF strpos(body,needle)=0 THEN RAISE EXCEPTION 'Media posting changed'; END IF;
 EXECUTE replace(body,needle,'PERFORM media_finish_invoice_cancellations(p_id,p_company,(s->>''date'')::date); '||needle);
 -- Reversed accruals are historical; do not consume coverage in the replacement
 -- invoice's cost plan or in later cost clearing/monthly calculations.
 FOR f IN SELECT oid FROM pg_proc WHERE pronamespace='public'::regnamespace AND prokind='f' AND proname IN ('tw_accounting_invoice_accrual_plan','tw_accounting_apply_invoice_accrual','tw_accounting_clear_cost_accrual','tw_accounting_monthly_plan') AND prosrc LIKE '%j.status=''posted''%' LOOP
  body:=pg_get_functiondef(f.oid);
  body:=regexp_replace(body,'\mj\.status=''posted''','j.status=''posted'' AND NOT EXISTS(SELECT 1 FROM tw_accounting_journals cancelled_reversal WHERE cancelled_reversal.reversal_of=j.id AND cancelled_reversal.status=''posted'')','g');
  EXECUTE body;
 END LOOP;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
