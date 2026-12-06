BEGIN;
-- Posted commercial amounts remain locked. Operational live evidence must still
-- advance so an already billed assignment can become eligible for recognition.
CREATE FUNCTION public.campaign_live_progress_only(p_table text,p_before jsonb,p_after jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT p_table IN('campaign_lines','assignment_deliverables','assignment_post_schedule')
 AND p_before-ARRAY['updated_at','metadata','live_date','status']=p_after-ARRAY['updated_at','metadata','live_date','status']
 AND (p_table='assignment_post_schedule' OR p_before->'status' IS NOT DISTINCT FROM p_after->'status')
 AND (p_table='assignment_post_schedule' OR p_table='assignment_deliverables' OR p_before->'live_date' IS NOT DISTINCT FROM p_after->'live_date')
 AND coalesce(p_before->'metadata','{}')-ARRAY['went_live','went_live_date','manual_went_live_date','live_date_source','publication_id','publication_live_date','assignment_live_date','assignment_live_previous_status','assignment_live_previous_workflow','bulk_manual_live_date','bulk_preserved_live_date','workflow_status']
 =coalesce(p_after->'metadata','{}')-ARRAY['went_live','went_live_date','manual_went_live_date','live_date_source','publication_id','publication_live_date','assignment_live_date','assignment_live_previous_status','assignment_live_previous_workflow','bulk_manual_live_date','bulk_preserved_live_date','workflow_status'];
$$;
REVOKE ALL ON FUNCTION campaign_live_progress_only(text,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE b text;needle text;BEGIN
 b:=pg_get_functiondef('guard_posted_campaign_edit()'::regprocedure);
 needle:='IF TG_OP=''UPDATE'' AND before_row=after_row THEN RETURN NEW; END IF;';
 IF strpos(b,needle)=0 THEN RAISE EXCEPTION 'Campaign guard changed';END IF;
 b:=replace(b,needle,needle||E'\n IF TG_OP=''UPDATE'' AND campaign_live_progress_only(TG_TABLE_NAME,before_row,after_row) THEN RETURN NEW;END IF;');
 EXECUTE b;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
