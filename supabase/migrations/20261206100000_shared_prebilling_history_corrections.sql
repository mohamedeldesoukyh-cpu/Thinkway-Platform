BEGIN;
-- Historical offsets and their originals must move together. The private
-- dependency set is derived from audited pending edits, never caller input.
CREATE FUNCTION public.tw_accounting_deferral_edit_journals(p_source uuid) RETURNS TABLE(id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH RECURSIVE journals(id) AS (
  SELECT x FROM tw_accounting_pending_deferral_edits e CROSS JOIN LATERAL
   unnest(ARRAY[(e.snapshot->>'journal_id')::uuid,(e.snapshot->>'release_journal_id')::uuid]) x
   WHERE e.source_journal_id=p_source AND x IS NOT NULL
  UNION
  SELECT CASE WHEN c.original_journal_id=j.id THEN c.correction_journal_id ELSE c.original_journal_id END
  FROM journals j JOIN tw_accounting_prebilling_corrections c ON j.id IN(c.original_journal_id,c.correction_journal_id)
 ) SELECT id FROM journals;
$$;
REVOKE ALL ON FUNCTION public.tw_accounting_deferral_edit_journals(uuid) FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE tw_accounting_journals DROP CONSTRAINT tw_pending_source;
ALTER TABLE tw_accounting_journals ADD CONSTRAINT tw_pending_source CHECK(status<>'pending' OR source_invoice_id IS NOT NULL AND reversal_of IS NULL OR resume_status IS NOT NULL OR automatic_source IN('cost_invoice','cost_adjustment','media_client_credit_note','media_vendor_credit_note','media_client_debit_note','media_vendor_debit_note','campaign_deferral','campaign_deferral_release','invoice_prebilling_correction'));

CREATE OR REPLACE FUNCTION public.tw_accounting_prebilling_history_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status AND OLD.status='posted' AND EXISTS(SELECT 1 FROM tw_accounting_prebilling_corrections WHERE original_journal_id=OLD.id OR correction_journal_id=OLD.id) THEN
  IF NEW.status<>'pending' OR NOT tw_accounting_can_manage() OR NOT EXISTS(
   SELECT 1 FROM tw_accounting_pending_deferral_edits e
   CROSS JOIN LATERAL tw_accounting_deferral_edit_journals(e.source_journal_id) j
   WHERE e.source_journal_id::text=current_setting('tw.deferral_correction',true) AND j.id=OLD.id
  ) THEN RAISE EXCEPTION 'This JV belongs to an audited prebilling correction. Unpost its source invoice to correct the linked JVs together.'; END IF;
 END IF;
 RETURN NEW;
END $$;

DO $$ DECLARE b text;old text;BEGIN
 b:=pg_get_functiondef('tw_accounting_pause_deferrals(uuid,text)'::regprocedure);
 old:=$s$  IF EXISTS(SELECT 1 FROM tw_accounting_pending_deferral_edits e WHERE e.source_journal_id<>p_journal AND ((e.snapshot->>'journal_id')::uuid=d.journal_id OR (d.release_journal_id IS NOT NULL AND (e.snapshot->>'release_journal_id')::uuid=d.release_journal_id))) THEN
   RAISE EXCEPTION 'Another invoice sharing this recognition JV is pending. Repost that invoice before correcting this one.';
  END IF;$s$;
 IF strpos(b,old)=0 THEN RAISE EXCEPTION 'Pending deferral guard changed';END IF;
 b:=replace(b,old,'');
 old:=$s$SELECT array_agg(DISTINCT x) INTO ids FROM tw_accounting_pending_deferral_edits e CROSS JOIN LATERAL unnest(ARRAY[(e.snapshot->>'journal_id')::uuid,(e.snapshot->>'release_journal_id')::uuid]) x WHERE source_journal_id=p_journal AND x IS NOT NULL;$s$;
 IF strpos(b,old)=0 THEN RAISE EXCEPTION 'Pause dependency lookup changed';END IF;
 b:=replace(b,old,'SELECT array_agg(id) INTO ids FROM tw_accounting_deferral_edit_journals(p_journal);');
 b:=replace(b,$s$j.status<>'posted' OR j.control_locked$s$,$s$(j.status<>'posted' AND NOT(j.status='pending' AND EXISTS(SELECT 1 FROM tw_accounting_pending_deferral_edits other CROSS JOIN LATERAL tw_accounting_deferral_edit_journals(other.source_journal_id) shared WHERE other.source_journal_id<>p_journal AND shared.id=j.id))) OR j.control_locked$s$);
 b:=replace(b,'WHERE id=ANY(ids);','WHERE id=ANY(ids) AND status=''posted'';');EXECUTE b;
 b:=pg_get_functiondef('tw_accounting_resume_deferrals(uuid)'::regprocedure);
 old:=$s$SELECT array_agg(DISTINCT x) INTO jn FROM tw_accounting_pending_deferral_edits e CROSS JOIN LATERAL unnest(ARRAY[(e.snapshot->>'journal_id')::uuid,(e.snapshot->>'release_journal_id')::uuid]) x WHERE source_journal_id=p_journal AND x IS NOT NULL;$s$;
 IF strpos(b,old)=0 THEN RAISE EXCEPTION 'Resume dependency lookup changed';END IF;
 b:=replace(b,old,'SELECT array_agg(id) INTO jn FROM tw_accounting_deferral_edit_journals(p_journal);');
 old:=$s$UPDATE tw_accounting_journals SET status='posted',posted_at=now(),posted_by=auth.uid(),version=version+1 WHERE id=ANY(jn);
 DELETE FROM tw_accounting_pending_deferral_edits WHERE source_journal_id=p_journal;$s$;
 IF strpos(b,old)=0 THEN RAISE EXCEPTION 'Resume writer changed';END IF;
 b:=replace(b,old,$s$DELETE FROM tw_accounting_pending_deferral_edits WHERE source_journal_id=p_journal;
 UPDATE tw_accounting_journals j SET status='posted',posted_at=now(),posted_by=auth.uid(),version=j.version+1 WHERE j.id=ANY(jn)
  AND NOT EXISTS(SELECT 1 FROM tw_accounting_pending_deferral_edits e CROSS JOIN LATERAL tw_accounting_deferral_edit_journals(e.source_journal_id) remaining WHERE remaining.id=j.id);$s$);
 EXECUTE b;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
