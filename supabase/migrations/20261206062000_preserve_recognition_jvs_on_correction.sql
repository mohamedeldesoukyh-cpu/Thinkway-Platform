BEGIN;
ALTER TABLE tw_accounting_journals DROP CONSTRAINT tw_pending_source;
ALTER TABLE tw_accounting_journals ADD CONSTRAINT tw_pending_source CHECK(status<>'pending' OR source_invoice_id IS NOT NULL AND reversal_of IS NULL OR resume_status IS NOT NULL OR automatic_source IN('cost_invoice','cost_adjustment','media_client_credit_note','media_vendor_credit_note','media_client_debit_note','media_vendor_debit_note','campaign_deferral','campaign_deferral_release'));
CREATE TABLE public.tw_accounting_pending_deferral_edits (
 source_journal_id uuid NOT NULL REFERENCES tw_accounting_journals(id),
 deferral_id uuid NOT NULL REFERENCES tw_accounting_live_deferrals(id),
 snapshot jsonb NOT NULL, reason text NOT NULL, created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(source_journal_id,deferral_id)
);
ALTER TABLE tw_accounting_pending_deferral_edits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tw_accounting_pending_deferral_edits FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON tw_accounting_pending_deferral_edits TO authenticated;
CREATE POLICY accounting_pending_deferral_read ON tw_accounting_pending_deferral_edits FOR SELECT TO authenticated USING(coalesce((tw_module_access()->>'accounting')::boolean,false));
CREATE TRIGGER accounting_pending_deferral_audit AFTER INSERT OR UPDATE OR DELETE ON tw_accounting_pending_deferral_edits FOR EACH ROW EXECUTE FUNCTION tw_accounting_audit_change();

CREATE FUNCTION public.tw_accounting_pause_deferrals(p_journal uuid,p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d record;j record;ids uuid[];prior text;
BEGIN
 IF NOT tw_accounting_can_manage() THEN RAISE EXCEPTION 'Accounting management required' USING ERRCODE='42501'; END IF;
 FOR d IN SELECT x.*,l.account_code FROM tw_accounting_live_deferrals x JOIN tw_accounting_journal_lines l ON l.journal_id=x.journal_id AND l.line_number=x.pnl_line_number
 WHERE EXISTS(SELECT 1 FROM unnest(x.source_line_ids) s WHERE split_part(s,':',1)=p_journal::text) ORDER BY x.id FOR UPDATE OF x LOOP
  IF EXISTS(SELECT 1 FROM tw_accounting_pending_deferral_edits e WHERE e.source_journal_id<>p_journal AND ((e.snapshot->>'journal_id')::uuid=d.journal_id OR (d.release_journal_id IS NOT NULL AND (e.snapshot->>'release_journal_id')::uuid=d.release_journal_id))) THEN
   RAISE EXCEPTION 'Another invoice sharing this recognition JV is pending. Repost that invoice before correcting this one.';
  END IF;
  INSERT INTO tw_accounting_pending_deferral_edits(source_journal_id,deferral_id,snapshot,reason)
   VALUES(p_journal,d.id,to_jsonb(d),p_reason) ON CONFLICT DO NOTHING;
 END LOOP;
 SELECT array_agg(DISTINCT x) INTO ids FROM tw_accounting_pending_deferral_edits e CROSS JOIN LATERAL unnest(ARRAY[(e.snapshot->>'journal_id')::uuid,(e.snapshot->>'release_journal_id')::uuid]) x WHERE source_journal_id=p_journal AND x IS NOT NULL;
 FOR j IN SELECT * FROM tw_accounting_journals WHERE id=ANY(ids) ORDER BY id FOR UPDATE LOOP
  IF j.status<>'posted' OR j.control_locked OR EXISTS(SELECT 1 FROM tw_accounting_journals WHERE reversal_of=j.id) THEN RAISE EXCEPTION 'Resolve prebilling journal locks or reversals before correcting this invoice'; END IF;
  IF NOT EXISTS(SELECT 1 FROM tw_accounting_years y JOIN tw_accounting_periods p ON p.year_id=y.id WHERE y.company_id=j.company_id AND j.entry_date BETWEEN p.start_date AND p.end_date AND NOT p.is_closed) THEN RAISE EXCEPTION 'The recognition JV period is closed. Reopen it before correcting the invoice.'; END IF;
 END LOOP;
 prior:=current_setting('tw.deferral_correction',true);PERFORM set_config('tw.deferral_correction',p_journal::text,true);
 UPDATE tw_accounting_journals SET status='pending',unposted_at=now(),unposted_by=auth.uid(),unpost_reason=p_reason,version=version+1 WHERE id=ANY(ids);
 -- Keep the capability until the caller has set the source JV pending.
END $$;
REVOKE ALL ON FUNCTION tw_accounting_pause_deferrals(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.tw_accounting_live_deferral_dependency_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status AND OLD.status='posted' AND EXISTS(
  SELECT 1 FROM tw_accounting_live_deferrals d WHERE d.journal_id=OLD.id OR d.release_journal_id=OLD.id OR EXISTS(SELECT 1 FROM unnest(d.source_line_ids) s WHERE split_part(s,':',1)=OLD.id::text)) THEN
  IF NOT tw_accounting_can_manage() OR NOT EXISTS(SELECT 1 FROM tw_accounting_pending_deferral_edits e WHERE e.source_journal_id::text=current_setting('tw.deferral_correction',true) AND (e.source_journal_id=OLD.id OR e.snapshot->>'journal_id'=OLD.id::text OR e.snapshot->>'release_journal_id'=OLD.id::text OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(e.snapshot->'source_line_ids') src WHERE split_part(src,':',1)=OLD.id::text))) THEN
   RAISE EXCEPTION 'This JV has tracked recognition. Unpost its source invoice or cost to correct and repost the same JVs.';
  END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION public.tw_accounting_resume_deferrals(p_journal uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_column
DECLARE e record;d tw_accounting_live_deferrals%ROWTYPE;a campaign_lines%ROWTYPE;ids text[];amount numeric;native numeric;r record;jn uuid[];
BEGIN
 IF NOT tw_accounting_can_manage() THEN RAISE EXCEPTION 'Accounting management required' USING ERRCODE='42501'; END IF;
 SELECT array_agg(DISTINCT x) INTO jn FROM tw_accounting_pending_deferral_edits e CROSS JOIN LATERAL unnest(ARRAY[(e.snapshot->>'journal_id')::uuid,(e.snapshot->>'release_journal_id')::uuid]) x WHERE source_journal_id=p_journal AND x IS NOT NULL;
 FOR r IN SELECT * FROM tw_accounting_journals WHERE id=ANY(jn) ORDER BY id FOR UPDATE LOOP
  IF r.status<>'pending' OR r.control_locked OR EXISTS(SELECT 1 FROM tw_accounting_journals WHERE reversal_of=r.id) THEN RAISE EXCEPTION 'Recognition JV must remain pending and unlocked before reposting'; END IF;
  IF NOT EXISTS(SELECT 1 FROM tw_accounting_years y JOIN tw_accounting_periods p ON p.year_id=y.id WHERE y.company_id=r.company_id AND r.entry_date BETWEEN p.start_date AND p.end_date AND NOT p.is_closed) THEN RAISE EXCEPTION 'The recognition JV period is closed. Reopen it before reposting.'; END IF;
 END LOOP;
 FOR e IN SELECT * FROM tw_accounting_pending_deferral_edits WHERE source_journal_id=p_journal ORDER BY deferral_id FOR UPDATE LOOP
  SELECT * INTO STRICT d FROM tw_accounting_live_deferrals WHERE id=e.deferral_id FOR UPDATE;
  SELECT * INTO STRICT a FROM campaign_lines WHERE id=d.assignment_id;
  SELECT array_agg(l.journal_id::text||':'||l.line_number ORDER BY l.line_number) INTO ids FROM tw_accounting_journal_lines l
   WHERE l.journal_id=p_journal AND l.account_code=e.snapshot->>'account_code'
   AND (l.description ~ ('(^|[^A-Za-z0-9-])'||a.document_number||'([^A-Za-z0-9-]|$)') OR EXISTS(SELECT 1 FROM tw_accounting_cost_invoices c WHERE c.journal_id=p_journal AND c.assignment_line_id=a.id))
   AND l.description NOT LIKE 'Revised cost / retain adjustment %';
  IF ids IS NULL THEN RAISE EXCEPTION 'Tracked assignment or revenue account was removed. Restore it or resolve its recognition before reposting.'; END IF;
  -- The rebuilt original cost contains the full revised expense. Historical
  -- adjustment offsets are excluded above, so their old positive sources must
  -- also leave this tracker rather than count the same expense twice.
  ids:=ids||ARRAY(SELECT s FROM unnest(d.source_line_ids) s WHERE split_part(s,':',1)<>p_journal::text AND NOT EXISTS(
   SELECT 1 FROM tw_accounting_cost_invoices c JOIN tw_accounting_journals aj ON aj.company_id=c.company_id AND aj.reference=c.number AND aj.automatic_source='cost_adjustment'
   WHERE c.journal_id=p_journal AND aj.id::text=split_part(s,':',1)));
  SELECT sum(l.debit+l.credit),sum(l.foreign_debit+l.foreign_credit) INTO amount,native FROM tw_accounting_journal_lines l WHERE l.journal_id::text||':'||l.line_number=ANY(ids);
  IF amount IS NULL OR amount<=0 THEN RAISE EXCEPTION 'Tracked recognition amount must remain positive'; END IF;
  UPDATE tw_accounting_live_deferrals SET source_line_ids=ids WHERE id=d.id;
  UPDATE tw_accounting_journal_lines SET debit=CASE WHEN debit>0 THEN amount ELSE 0 END,credit=CASE WHEN credit>0 THEN amount ELSE 0 END,
   foreign_debit=CASE WHEN debit>0 THEN native ELSE 0 END,foreign_credit=CASE WHEN credit>0 THEN native ELSE 0 END
   WHERE journal_id=d.journal_id AND line_number IN(d.pnl_line_number,d.counter_line_number);
  IF d.release_journal_id IS NOT NULL THEN
   -- The release writer orders deferrals by id and each pair by line number.
   FOR r IN SELECT * FROM (SELECT x.id,row_number() OVER(ORDER BY x.id,n.line) AS release_line FROM tw_accounting_live_deferrals x CROSS JOIN LATERAL unnest(ARRAY[x.pnl_line_number,x.counter_line_number]) n(line) WHERE x.release_journal_id=d.release_journal_id) z WHERE z.id=d.id LOOP
    UPDATE tw_accounting_journal_lines SET debit=CASE WHEN debit>0 THEN amount ELSE 0 END,credit=CASE WHEN credit>0 THEN amount ELSE 0 END,
     foreign_debit=CASE WHEN debit>0 THEN native ELSE 0 END,foreign_credit=CASE WHEN credit>0 THEN native ELSE 0 END WHERE journal_id=d.release_journal_id AND line_number=r.release_line;
   END LOOP;
  END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM tw_accounting_journal_lines WHERE journal_id=ANY(jn) GROUP BY journal_id HAVING sum(debit-credit)<>0) THEN RAISE EXCEPTION 'Revised recognition journals do not balance'; END IF;
 UPDATE tw_accounting_journals SET status='posted',posted_at=now(),posted_by=auth.uid(),version=version+1 WHERE id=ANY(jn);
 DELETE FROM tw_accounting_pending_deferral_edits WHERE source_journal_id=p_journal;
 PERFORM set_config('tw.deferral_correction','',true);
END $$;
REVOKE ALL ON FUNCTION tw_accounting_resume_deferrals(uuid) FROM PUBLIC,anon,authenticated,service_role;

DO $$ DECLARE b text;BEGIN
 b:=pg_get_functiondef('tw_accounting_detach_invoice_prebilling(uuid,uuid,uuid,text)'::regprocedure);
 -- Replace old offset generation with an audited pending state, retaining all IDs.
 EXECUTE 'CREATE OR REPLACE FUNCTION public.tw_accounting_detach_invoice_prebilling(p_invoice uuid,p_company uuid,p_journal uuid,p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$ BEGIN PERFORM tw_accounting_pause_deferrals(p_journal,p_reason); END $f$';
 b:=pg_get_functiondef('tw_accounting_restore_invoice_prebilling(uuid,uuid,uuid)'::regprocedure);
 b:=replace(b,'BEGIN',E'BEGIN\n PERFORM tw_accounting_resume_deferrals(p_journal);');EXECUTE b;
 b:=pg_get_functiondef('tw_accounting_prebilling_invoice_plan(uuid,jsonb)'::regprocedure);
 b:=replace(b,'IF NOT EXISTS(SELECT 1 FROM tw_accounting_prebilling_corrections WHERE invoice_id=p_invoice AND NOT restored)',
 'IF NOT EXISTS(SELECT 1 FROM tw_accounting_prebilling_corrections WHERE invoice_id=p_invoice AND NOT restored) AND NOT EXISTS(SELECT 1 FROM tw_accounting_pending_deferral_edits e JOIN tw_accounting_invoice_submissions s ON s.journal_id=e.source_journal_id WHERE s.invoice_id=p_invoice)');EXECUTE b;
 b:=pg_get_functiondef('tw_accounting_cost_unpost(uuid,uuid,integer,text)'::regprocedure);
 b:=replace(b,'UPDATE tw_accounting_journals SET status=''pending'',unposted_by=auth.uid(),unposted_at=now(),unpost_reason=p_reason,version=version+1 WHERE id=j.id;',
 'PERFORM tw_accounting_pause_deferrals(j.id,p_reason); UPDATE tw_accounting_journals SET status=''pending'',unposted_by=auth.uid(),unposted_at=now(),unpost_reason=p_reason,version=version+1 WHERE id=j.id;');EXECUTE b;
 b:=pg_get_functiondef('tw_accounting_cost_post(uuid,uuid,integer,numeric)'::regprocedure);
 b:=replace(b,' RETURN j;',E' PERFORM tw_accounting_resume_deferrals(j);\n RETURN j;');EXECUTE b;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;


