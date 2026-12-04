-- Development only. All fixtures and test functions are temporary and rolled back.
-- Exercise the installed trigger body with a deterministic posted-campaign lookup.
BEGIN;
CREATE TEMP TABLE client_ios (
 id uuid PRIMARY KEY, campaign_header_id uuid, status text, is_superseded boolean,
 amount numeric, snapshot jsonb, signed_at timestamptz,
 lifecycle_reason_code text, lifecycle_reason_detail text,
 lifecycle_changed_at timestamptz, lifecycle_changed_by uuid, updated_at timestamptz
);
INSERT INTO client_ios VALUES (
 gen_random_uuid(),gen_random_uuid(),'approved',false,57000,'{"creator":"original"}',now(),
 null,null,null,null,now()
);
DO $$ DECLARE body text; BEGIN
 SELECT pg_get_functiondef('public.guard_posted_campaign_edit()'::regprocedure) INTO body;
 body:=replace(body,'FUNCTION public.guard_posted_campaign_edit()', 'FUNCTION pg_temp.test_guard_posted_campaign_edit()');
 IF strpos(body,'ELSE campaign_accounting_is_posted(campaign) END')=0 THEN
   RAISE EXCEPTION 'Test posted lookup changed';
 END IF;
 body:=replace(body,'ELSE campaign_accounting_is_posted(campaign) END','ELSE true END');
 EXECUTE body;
END $$;
CREATE TRIGGER accounting_guard BEFORE INSERT OR UPDATE OR DELETE ON client_ios
 FOR EACH ROW EXECUTE FUNCTION pg_temp.test_guard_posted_campaign_edit();
DO $$ BEGIN
 BEGIN
   UPDATE client_ios SET status='revision_required',amount=1,
    lifecycle_reason_code='creator_replaced',lifecycle_reason_detail='Replacement requires review',lifecycle_changed_at=now();
   RAISE EXCEPTION 'FAIL: changing amount was allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
   UPDATE client_ios SET status='revision_required',snapshot='{}',
    lifecycle_reason_code='creator_replaced',lifecycle_reason_detail='Replacement requires review',lifecycle_changed_at=now();
   RAISE EXCEPTION 'FAIL: changing issued content was allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
   UPDATE client_ios SET status='revision_required';
   RAISE EXCEPTION 'FAIL: unaudited transition was allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 UPDATE client_ios SET status='revision_required',lifecycle_reason_code='creator_replaced',
  lifecycle_reason_detail='Replacement requires review',lifecycle_changed_at=now(),updated_at=now();
 IF NOT EXISTS(SELECT 1 FROM client_ios WHERE status='revision_required' AND amount=57000 AND snapshot='{"creator":"original"}') THEN
   RAISE EXCEPTION 'FAIL: warning not recorded or issued data changed';
 END IF;
 BEGIN
   UPDATE client_ios SET status='approved';
   RAISE EXCEPTION 'FAIL: restoring approval was allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
   DELETE FROM client_ios;
   RAISE EXCEPTION 'FAIL: deleting issued IO was allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 RAISE NOTICE 'PASS: review flag allowed; amount, snapshot, approval, unaudited status and deletion protected';
END $$;
ROLLBACK;
