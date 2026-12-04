BEGIN;
-- Retain the original tracked entry after detaching its source line references
-- so the pending invoice JV can be rebuilt without losing the audit trail.
CREATE TABLE public.tw_accounting_prebilling_corrections (
 deferral_id uuid PRIMARY KEY,
 company_id uuid NOT NULL REFERENCES tw_accounting_companies(id),
 invoice_id uuid NOT NULL REFERENCES invoices(id),
 original_journal_id uuid NOT NULL REFERENCES tw_accounting_journals(id),
 correction_journal_id uuid NOT NULL REFERENCES tw_accounting_journals(id),
 snapshot jsonb NOT NULL,
 reason text NOT NULL,
 restored boolean NOT NULL DEFAULT false,
 created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tw_accounting_prebilling_corrections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tw_accounting_prebilling_corrections FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.tw_accounting_prebilling_corrections TO authenticated;
CREATE POLICY accounting_prebilling_corrections_read ON public.tw_accounting_prebilling_corrections FOR SELECT TO authenticated
 USING(coalesce((tw_module_access()->>'accounting')::boolean,false));
CREATE TRIGGER accounting_prebilling_correction_audit AFTER INSERT OR UPDATE OR DELETE ON public.tw_accounting_prebilling_corrections
 FOR EACH ROW EXECUTE FUNCTION tw_accounting_audit_change();

CREATE FUNCTION public.tw_accounting_detach_invoice_prebilling(p_invoice uuid,p_company uuid,p_journal uuid,p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d record;l record;original tw_accounting_journals%ROWTYPE;jid uuid;n integer:=0;template jsonb;
 today date:=(now() AT TIME ZONE 'Africa/Cairo')::date;
BEGIN
 FOR d IN SELECT * FROM tw_accounting_live_deferrals x WHERE x.company_id=p_company
  AND EXISTS(SELECT 1 FROM unnest(x.source_line_ids) s WHERE split_part(s,':',1)=p_journal::text) ORDER BY x.id FOR UPDATE
 LOOP
  IF d.release_journal_id IS NOT NULL THEN RAISE EXCEPTION 'Revenue prebilling has already been released. Review its recognition journals before correcting the invoice'; END IF;
  IF EXISTS(SELECT 1 FROM unnest(d.source_line_ids) s WHERE split_part(s,':',1)<>p_journal::text) THEN
   RAISE EXCEPTION 'Prebilling combines multiple invoices. Review the shared deferral before correcting this invoice'; END IF;
  SELECT * INTO STRICT original FROM tw_accounting_journals WHERE id=d.journal_id FOR UPDATE;
  IF original.status<>'posted' OR original.control_locked OR EXISTS(SELECT 1 FROM tw_accounting_journals WHERE reversal_of=original.id) THEN
   RAISE EXCEPTION 'Resolve prebilling journal locks or reversals before correcting this invoice'; END IF;
  IF NOT EXISTS(SELECT 1 FROM tw_accounting_journal_lines x JOIN tw_accounting_accounts a ON a.company_id=x.company_id AND a.code=x.account_code
   WHERE x.journal_id=d.journal_id AND x.line_number=d.pnl_line_number AND a.account_type='Revenue') THEN
   RAISE EXCEPTION 'Only revenue prebilling can be corrected with a client invoice'; END IF;
  IF jid IS NULL THEN
   jid:=gen_random_uuid();
   INSERT INTO tw_accounting_journals(id,company_id,entry_date,activation_date,reference,memo,automatic_source,created_by,transaction_currency,exchange_rate,exchange_rate_date)
   SELECT jid,p_company,today,today,document_number||' / prebilling correction',p_reason,'invoice_prebilling_correction',auth.uid(),c.base_currency,1,today
   FROM invoices i JOIN tw_accounting_companies c ON c.id=p_company WHERE i.id=p_invoice;
  END IF;
  FOR l IN SELECT * FROM tw_accounting_journal_lines WHERE journal_id=d.journal_id AND line_number IN(d.pnl_line_number,d.counter_line_number) ORDER BY line_number LOOP
   n:=n+1;
   template:=to_jsonb(l)||jsonb_build_object('journal_id',jid,'line_number',n,'entered_side',NULL,'entered_amount',NULL,
    'description',left('Invoice correction / offset prebilling / '||original.voucher_number||' / '||p_reason,500),
    'debit',l.credit,'credit',l.debit,'foreign_debit',l.foreign_credit,'foreign_credit',l.foreign_debit);
   INSERT INTO tw_accounting_journal_lines SELECT (jsonb_populate_record(NULL::tw_accounting_journal_lines,template)).*;
  END LOOP;
  INSERT INTO tw_accounting_prebilling_corrections(deferral_id,company_id,invoice_id,original_journal_id,correction_journal_id,snapshot,reason)
  VALUES(d.id,p_company,p_invoice,d.journal_id,jid,to_jsonb(d)||jsonb_build_object('pnlAccount',(SELECT account_code FROM tw_accounting_journal_lines WHERE journal_id=d.journal_id AND line_number=d.pnl_line_number)),p_reason);
  DELETE FROM tw_accounting_live_deferrals WHERE id=d.id;
 END LOOP;
 IF jid IS NOT NULL THEN PERFORM tw_accounting_finish_receipt_journal(jid); END IF;
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_detach_invoice_prebilling(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.tw_accounting_restore_invoice_prebilling(p_invoice uuid,p_company uuid,p_journal uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record;a campaign_lines%ROWTYPE;ids jsonb;items jsonb:='[]'; today date:=(now() AT TIME ZONE 'Africa/Cairo')::date;
BEGIN
 FOR r IN SELECT DISTINCT snapshot->>'assignment_id' AS assignment,snapshot->>'pnlAccount' AS account
  FROM tw_accounting_prebilling_corrections WHERE invoice_id=p_invoice AND company_id=p_company AND NOT restored
 LOOP
  SELECT * INTO STRICT a FROM campaign_lines WHERE id=r.assignment::uuid;
  -- Removed creators and already-live lines must not gain a new deferral.
  IF a.status::text='cancelled' OR (coalesce(a.metadata->>'went_live','true')<>'false' AND nullif(a.metadata->>'went_live_date','') IS NOT NULL AND (a.metadata->>'went_live_date')::date<=today) THEN CONTINUE; END IF;
  SELECT jsonb_agg(l.journal_id::text||':'||l.line_number ORDER BY l.line_number) INTO ids
  FROM tw_accounting_journal_lines l WHERE l.journal_id=p_journal AND l.account_code=r.account AND l.credit>0 AND l.debit=0
   AND l.description ~ ('(^|[^A-Za-z0-9-])'||a.document_number||'([^A-Za-z0-9-]|$)');
  IF ids IS NOT NULL THEN items:=items||jsonb_build_array(jsonb_build_object('assignment',a.id,'sources',ids));
  ELSIF EXISTS(SELECT 1 FROM tw_accounting_journal_lines l JOIN tw_accounting_accounts ac ON ac.company_id=l.company_id AND ac.code=l.account_code
   WHERE l.journal_id=p_journal AND ac.account_type='Revenue' AND l.description ~ ('(^|[^A-Za-z0-9-])'||a.document_number||'([^A-Za-z0-9-]|$)')) THEN
   RAISE EXCEPTION 'Revenue mapping changed for tracked prebilling. Review the deferral before reposting';
  END IF;
 END LOOP;
 IF jsonb_array_length(items)>0 THEN
  PERFORM tw_accounting_defer_campaign_lines(p_company,greatest(today,(SELECT entry_date FROM tw_accounting_journals WHERE id=p_journal)),
   'Invoice prebilling repost / '||p_invoice||' / '||(SELECT version FROM tw_accounting_invoice_submissions WHERE invoice_id=p_invoice),items);
 END IF;
 UPDATE tw_accounting_prebilling_corrections SET restored=true WHERE invoice_id=p_invoice AND company_id=p_company AND NOT restored;
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_restore_invoice_prebilling(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- The normal invoice writer still checks permissions/version/period/receipts,
-- locks and accrual clearings. A failed unpost rolls back the offset as well.
-- Ordinary invoice posting aggregates revenue. A corrected tracked invoice
-- needs assignment-level revenue lines again so only its own prebilling is
-- restored. Split the existing plan without changing any account totals.
CREATE FUNCTION public.tw_accounting_prebilling_invoice_plan(p_invoice uuid,p_plan jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb:=jsonb_build_array(p_plan->'lines'->0);k text;idx integer:=0;line jsonb;r record;parts jsonb;
 v numeric;rev numeric;ur numeric;af numeric;w numeric;u numeric;amount numeric;running numeric;prior numeric;local_amount numeric;total numeric;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_prebilling_corrections WHERE invoice_id=p_invoice AND NOT restored) THEN RETURN p_plan;END IF;
 FOREACH k IN ARRAY ARRAY['assignment_revenue','usage_rights_revenue','agency_fee'] LOOP
  total:=(p_plan->'components'->>k)::numeric;IF total=0 THEN CONTINUE;END IF;
  idx:=idx+1;line:=p_plan->'lines'->idx;running:=0;prior:=0;
  FOR r IN SELECT i.*,c.document_number FROM invoice_line_items i LEFT JOIN campaign_lines c ON c.id=i.campaign_line_id WHERE i.invoice_id=p_invoice ORDER BY i.sort_order,i.id LOOP
   v:=round(coalesce(r.revenue_before_vat,0),2);parts:=r.metadata->'accounting_components';
   IF parts IS NULL THEN rev:=v;ur:=0;af:=0;
   ELSE
    rev:=coalesce((parts->>'assignment_revenue')::numeric,0);ur:=coalesce((parts->>'usage_rights_revenue')::numeric,0);af:=coalesce((parts->>'agency_fee')::numeric,0);w:=rev+ur+af;
    IF least(rev,ur,af)<0 OR w<=0 THEN RAISE EXCEPTION 'Invalid saved invoice component breakdown';END IF;
    u:=round(v*(rev+ur)/w,2);rev:=round(v*rev/w,2);ur:=u-rev;af:=v-u;
   END IF;
   amount:=CASE k WHEN 'assignment_revenue' THEN rev WHEN 'usage_rights_revenue' THEN ur ELSE af END;
   IF amount=0 THEN CONTINUE;END IF;
   running:=running+amount;local_amount:=round((line->>'credit')::numeric*running/total,2)-prior;prior:=prior+local_amount;
   IF local_amount<=0 THEN RAISE EXCEPTION 'Tracked revenue line is below one local-currency cent';END IF;
   result:=result||jsonb_build_array(line||jsonb_build_object('description',concat_ws(' / ',r.document_number,line->>'description'),'credit',local_amount::text,'foreignCredit',amount::text));
  END LOOP;
  IF running<>total THEN RAISE EXCEPTION 'Tracked prebilling requires reconciled invoice line amounts';END IF;
 END LOOP;
 FOR line IN SELECT value FROM jsonb_array_elements(p_plan->'lines') WITH ORDINALITY WHERE ordinality>idx+1 LOOP result:=result||jsonb_build_array(line);END LOOP;
 RETURN jsonb_set(p_plan,'{lines}',result);
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_prebilling_invoice_plan(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

DO $$ DECLARE body text;needle text;BEGIN
 SELECT pg_get_functiondef('tw_accounting_unpost_invoice(uuid,uuid,integer,text)'::regprocedure) INTO body;
 needle:='UPDATE tw_accounting_journals SET status=''pending''';
 IF strpos(body,needle)=0 THEN RAISE EXCEPTION 'Invoice unpost writer changed';END IF;
 EXECUTE replace(body,needle,'PERFORM tw_accounting_detach_invoice_prebilling(p_invoice,p_company,j.id,p_reason); '||needle);
 SELECT pg_get_functiondef('tw_accounting_post_mapped_invoice(uuid,uuid,integer,date,text,text,text,numeric,jsonb,jsonb)'::regprocedure) INTO body;
 needle:='FOR l IN SELECT value FROM jsonb_array_elements(plan->''lines'')';
 IF strpos(body,needle)=0 THEN RAISE EXCEPTION 'Invoice plan writer changed';END IF;
 body:=replace(body,needle,'plan:=tw_accounting_prebilling_invoice_plan(p_invoice,plan); '||needle);
 needle:='RETURN jid;';
 IF strpos(body,needle)=0 THEN RAISE EXCEPTION 'Invoice posting writer changed';END IF;
 EXECUTE replace(body,needle,'PERFORM tw_accounting_restore_invoice_prebilling(p_invoice,p_company,jid); '||needle);
END $$;

-- Historical deferral and correcting entries remain immutable even after the
-- active tracker is detached. Ordinary direct journal unposting stays blocked.
CREATE FUNCTION public.tw_accounting_prebilling_history_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status AND OLD.status='posted' AND EXISTS(SELECT 1 FROM tw_accounting_prebilling_corrections WHERE original_journal_id=OLD.id OR correction_journal_id=OLD.id) THEN
  RAISE EXCEPTION 'This JV belongs to an audited prebilling correction'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_prebilling_history_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER accounting_prebilling_history_guard BEFORE UPDATE OF status ON tw_accounting_journals FOR EACH ROW EXECUTE FUNCTION tw_accounting_prebilling_history_guard();
NOTIFY pgrst,'reload schema';
COMMIT;
