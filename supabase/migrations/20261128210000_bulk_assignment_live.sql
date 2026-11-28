BEGIN;
CREATE OR REPLACE FUNCTION public.reconcile_assignment_went_live(p_line uuid, p_manual_date date DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE baseline date; prior_guard text; r record; actual date; actual_id uuid; target_ids uuid[];
BEGIN
 IF p_line IS NULL THEN RETURN; END IF;
 -- Serialize updates within a package, including simultaneous publications.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_line::text,0));

 -- Keep independent manual evidence separate from dates copied across the package.
 SELECT coalesce(p_manual_date,min(dt)) INTO baseline FROM (
  SELECT p_manual_date dt
  UNION ALL SELECT (metadata->>'manual_went_live_date')::date FROM campaign_lines WHERE id=p_line
  UNION ALL SELECT s.live_date FROM assignment_post_schedule s WHERE s.campaign_line_id=p_line
   AND (s.metadata->>'live_date_source'='manual' OR
    (coalesce(s.metadata->>'live_date_source','') NOT IN ('assignment','publication')
     AND NOT coalesce(s.metadata,'{}'::jsonb) ? 'assignment_live_date' AND s.status::text IN ('posted','published','live','verified')))
  UNION ALL SELECT d.live_date FROM assignment_deliverables d WHERE d.campaign_line_id=p_line
   AND (d.metadata->>'live_date_source'='manual' OR
    (coalesce(d.metadata->>'live_date_source','') NOT IN ('assignment','publication')
     AND NOT coalesce(d.metadata,'{}'::jsonb) ? 'assignment_live_date'
     AND d.metadata->>'workflow_status' IN ('posted','published','live','verified')))
 ) evidence WHERE dt <= (now() AT TIME ZONE 'Africa/Cairo')::date;
 prior_guard:=current_setting('app.assignment_live_sync',true);
 PERFORM set_config('app.assignment_live_sync','on',true);
 -- An explicit individual correction replaces previous bulk confirmations.
 IF p_manual_date IS NOT NULL AND current_setting('app.bulk_assignment_live',true) IS DISTINCT FROM 'on' THEN
  UPDATE assignment_post_schedule SET metadata=coalesce(metadata,'{}'::jsonb)-'bulk_manual_live_date' WHERE campaign_line_id=p_line;
  UPDATE assignment_deliverables SET metadata=coalesce(metadata,'{}'::jsonb)-'bulk_preserved_live_date' WHERE campaign_line_id=p_line;
 END IF;
 IF baseline IS NOT NULL THEN
  UPDATE campaign_lines SET metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('manual_went_live_date',baseline) WHERE id=p_line;
 END IF;
 -- Remove derived evidence before recalculating: copied dates must never sustain themselves.
 UPDATE assignment_post_schedule s SET live_date=NULL,
  status=(CASE WHEN s.status::text NOT IN ('posted','published','live','verified') THEN s.status::text
   WHEN s.metadata->>'assignment_live_previous_status' NOT IN ('posted','published','live','verified') THEN s.metadata->>'assignment_live_previous_status'
   ELSE 'draft' END)::assignment_post_status,
  metadata=coalesce(s.metadata,'{}'::jsonb)-ARRAY['went_live','live_date_source','publication_id','publication_live_date','assignment_live_date']
 WHERE s.campaign_line_id=p_line AND (s.metadata->>'live_date_source' IN ('assignment','publication') OR s.metadata ? 'assignment_live_date');
 UPDATE assignment_deliverables d SET live_date=NULL,
  metadata=(coalesce(d.metadata,'{}'::jsonb)-ARRAY['went_live','live_date_source','publication_id','publication_live_date','assignment_live_date','workflow_status'])
    ||jsonb_build_object('workflow_status',coalesce(d.metadata->>'assignment_live_previous_workflow','draft'))
 WHERE d.campaign_line_id=p_line AND (d.metadata->>'live_date_source' IN ('assignment','publication') OR d.metadata ? 'assignment_live_date');
 SELECT min(dt) INTO baseline FROM (
  SELECT baseline dt UNION ALL
  SELECT (p.publication_date AT TIME ZONE 'Africa/Cairo')::date FROM campaign_publications p WHERE publication_assignment_line(p)=p_line
 ) evidence WHERE dt <= (now() AT TIME ZONE 'Africa/Cairo')::date;
 IF baseline IS NULL THEN
  UPDATE campaign_lines SET metadata=coalesce(metadata,'{}'::jsonb)-ARRAY['went_live','went_live_date'] WHERE id=p_line;
  PERFORM set_config('app.assignment_live_sync',coalesce(prior_guard,''),true);
  RETURN;
 END IF;
 -- Remember the non-live workflow for future removal without changing commercial amounts.
 UPDATE assignment_post_schedule SET metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('assignment_live_previous_status',status::text)
 WHERE campaign_line_id=p_line AND status::text NOT IN ('posted','published','live','verified');
 UPDATE assignment_deliverables SET metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('assignment_live_previous_workflow',coalesce(metadata->>'workflow_status','draft'))
 WHERE campaign_line_id=p_line AND coalesce(metadata->>'workflow_status','draft') NOT IN ('posted','published','live','verified');
 INSERT INTO assignment_live_state_backup_20261014(table_name,row_id,previous_row)
 SELECT 'campaign_lines',id,to_jsonb(l) FROM campaign_lines l WHERE id=p_line ON CONFLICT DO NOTHING;
 UPDATE campaign_lines SET metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('went_live',true,'went_live_date',baseline)
 WHERE id=p_line AND (metadata->>'went_live_date' IS DISTINCT FROM baseline::text OR metadata->>'went_live' IS DISTINCT FROM 'true');

 INSERT INTO assignment_live_state_backup_20261014(table_name,row_id,previous_row)
 SELECT 'assignment_post_schedule',id,to_jsonb(s) FROM assignment_post_schedule s WHERE campaign_line_id=p_line
 ON CONFLICT DO NOTHING;
 INSERT INTO assignment_live_state_backup_20261014(table_name,row_id,previous_row)
 SELECT 'assignment_deliverables',id,to_jsonb(d) FROM assignment_deliverables d WHERE campaign_line_id=p_line
 ON CONFLICT DO NOTHING;
 -- Copied dates remain distinguishable from actual publication dates.
 UPDATE assignment_post_schedule SET live_date=baseline,status='posted',
  metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('went_live',true,'live_date_source','assignment','assignment_live_date',baseline)
 WHERE campaign_line_id=p_line AND (metadata->>'live_date_source' IS DISTINCT FROM 'publication');
 -- Resolve each actual publication to a post, never copy its date to unrelated ads.
 FOR r IN SELECT p.* FROM campaign_publications p WHERE publication_assignment_line(p)=p_line
  AND p.publication_date IS NOT NULL AND (p.publication_date AT TIME ZONE 'Africa/Cairo')::date <= (now() AT TIME ZONE 'Africa/Cairo')::date
  ORDER BY p.publication_date,p.id LOOP
  actual:=(r.publication_date AT TIME ZONE 'Africa/Cairo')::date;
  target_ids:=NULL;
  IF r.assignment_post_schedule_id IS NOT NULL THEN
   SELECT array_agg(id) INTO target_ids FROM assignment_post_schedule WHERE id=r.assignment_post_schedule_id AND campaign_line_id=p_line;
  ELSE
   SELECT array_agg(s.id ORDER BY s.sequence_number,s.id) INTO target_ids
   FROM assignment_post_schedule s JOIN assignment_deliverables d ON d.id=s.assignment_deliverable_id
   WHERE s.campaign_line_id=p_line AND
    (CASE WHEN r.assignment_deliverable_id IS NOT NULL THEN d.id=r.assignment_deliverable_id ELSE
     replace(replace(lower(d.platform),'instagram','ig'),'tiktok','tt')=replace(replace(lower(r.platform),'instagram','ig'),'tiktok','tt')
     AND replace(replace(lower(d.deliverable_type),'instagram','ig'),'tiktok','tt')=replace(replace(lower(r.publication_type),'instagram','ig'),'tiktok','tt') END);
  END IF;
  IF cardinality(target_ids)>0 THEN
   -- Keep an established publication mapping; otherwise use the first unclaimed post.
   SELECT s.id INTO actual_id FROM assignment_post_schedule s WHERE s.id=ANY(target_ids)
    AND s.metadata->>'publication_id'=r.id::text LIMIT 1;
   IF actual_id IS NULL THEN
    SELECT s.id INTO actual_id FROM assignment_post_schedule s WHERE s.id=ANY(target_ids)
     AND (s.metadata->>'publication_id' IS NULL OR s.metadata->>'live_date_source'<>'publication')
     ORDER BY s.sequence_number,s.id LIMIT 1;
   END IF;
   IF actual_id IS NULL AND cardinality(target_ids)=1 THEN actual_id:=target_ids[1]; END IF;
   IF actual_id IS NOT NULL THEN
    UPDATE assignment_post_schedule SET live_date=actual,status='posted',
     metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('went_live',true,'live_date_source','publication',
       'publication_id',r.id,'publication_live_date',actual,'assignment_live_date',baseline)
    WHERE id=actual_id;
   END IF;
  END IF;
 END LOOP;
 UPDATE assignment_post_schedule SET status='posted',metadata=coalesce(metadata,'{}'::jsonb)||'{"went_live":true}'::jsonb
 WHERE campaign_line_id=p_line AND status::text<>'posted';
 UPDATE assignment_deliverables d SET live_date=coalesce((SELECT min(s.live_date) FROM assignment_post_schedule s WHERE s.assignment_deliverable_id=d.id),baseline),
  metadata=coalesce(d.metadata,'{}'::jsonb)||jsonb_build_object('went_live',true,'workflow_status','posted','assignment_live_date',baseline)
 WHERE d.campaign_line_id=p_line;
 -- Explicit bulk confirmations survive reconciliation; actual publication evidence wins.
 UPDATE assignment_post_schedule SET live_date=(metadata->>'bulk_manual_live_date')::date
 WHERE campaign_line_id=p_line AND metadata->>'bulk_manual_live_date' IS NOT NULL
 AND metadata->>'live_date_source' IS DISTINCT FROM 'publication';
 UPDATE assignment_deliverables SET live_date=coalesce((metadata->>'bulk_preserved_live_date')::date,
 (SELECT min(s.live_date) FROM assignment_post_schedule s WHERE s.assignment_deliverable_id=assignment_deliverables.id),live_date)
 WHERE campaign_line_id=p_line;
 PERFORM set_config('app.assignment_live_sync',coalesce(prior_guard,''),true);
END $$;


CREATE OR REPLACE FUNCTION public.bulk_record_assignment_went_live(p_campaign uuid,p_lines uuid[],p_date date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE line_id uuid; changed integer:=0; prior_guard text; prior_bulk text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.can_access_campaign_header(p_campaign) OR NOT public.has_permission('campaigns.write') THEN
  RAISE EXCEPTION 'You do not have permission to update this campaign';
 END IF;
 IF p_date IS NULL OR p_date>(now() AT TIME ZONE 'Africa/Cairo')::date THEN RAISE EXCEPTION 'Choose an actual date, not a future date'; END IF;
 IF coalesce(cardinality(p_lines),0)=0 OR cardinality(p_lines)>1000 THEN RAISE EXCEPTION 'Choose 1 to 1000 assignments'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(p_lines) x WHERE x IS NULL OR NOT EXISTS(SELECT 1 FROM campaign_lines l WHERE l.id=x AND l.campaign_header_id=p_campaign)) THEN
  RAISE EXCEPTION 'An assignment does not belong to this campaign';
 END IF;
 prior_guard:=current_setting('app.assignment_live_sync',true);
 prior_bulk:=current_setting('app.bulk_assignment_live',true);
 PERFORM set_config('app.bulk_assignment_live','on',true);
 FOR line_id IN SELECT DISTINCT x FROM unnest(p_lines) x ORDER BY x LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended(line_id::text,0));
  IF NOT EXISTS(SELECT 1 FROM assignment_post_schedule WHERE campaign_line_id=line_id AND live_date IS NULL)
   AND NOT EXISTS(SELECT 1 FROM assignment_deliverables WHERE campaign_line_id=line_id AND live_date IS NULL) THEN CONTINUE; END IF;
  PERFORM set_config('app.assignment_live_sync','on',true);
  UPDATE assignment_post_schedule SET metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('bulk_manual_live_date',coalesce(live_date,p_date))
  WHERE campaign_line_id=line_id AND metadata->>'live_date_source' IS DISTINCT FROM 'publication';
  UPDATE assignment_deliverables SET metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('bulk_preserved_live_date',live_date)
  WHERE campaign_line_id=line_id AND live_date IS NOT NULL;
  PERFORM reconcile_assignment_went_live(line_id,p_date);
  changed:=changed+1;
 END LOOP;
 PERFORM set_config('app.assignment_live_sync',coalesce(prior_guard,''),true);
 PERFORM set_config('app.bulk_assignment_live',coalesce(prior_bulk,''),true);
 RETURN changed;
END $$;
REVOKE ALL ON FUNCTION public.bulk_record_assignment_went_live(uuid,uuid[],date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bulk_record_assignment_went_live(uuid,uuid[],date) TO authenticated;
COMMIT;

