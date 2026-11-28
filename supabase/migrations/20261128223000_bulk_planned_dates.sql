BEGIN;
CREATE OR REPLACE FUNCTION public.bulk_set_assignment_planned_date(p_campaign uuid,p_lines uuid[],p_date date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE changed integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.can_access_campaign_header(p_campaign) OR NOT public.has_permission('campaigns.write') THEN
  RAISE EXCEPTION 'You do not have permission to update this campaign';
 END IF;
 IF p_date IS NULL OR NOT isfinite(p_date) THEN RAISE EXCEPTION 'Choose a valid planned date'; END IF;
 IF coalesce(cardinality(p_lines),0)=0 OR cardinality(p_lines)>1000 THEN RAISE EXCEPTION 'Choose 1 to 1000 assignments'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(p_lines) x WHERE x IS NULL OR NOT EXISTS(SELECT 1 FROM campaign_lines l WHERE l.id=x AND l.campaign_header_id=p_campaign)) THEN
  RAISE EXCEPTION 'An assignment does not belong to this campaign';
 END IF;
 -- Conditional UPDATE rechecks the empty-date predicate after concurrent writes.
 UPDATE assignment_deliverables d SET metadata=coalesce(d.metadata,'{}'::jsonb)||jsonb_build_object('planned_posting_date',p_date)
 FROM campaign_lines l WHERE l.id=d.campaign_line_id AND l.campaign_header_id=p_campaign AND l.id=ANY(p_lines)
 AND nullif(btrim(d.metadata->>'planned_posting_date'),'') IS NULL;
 GET DIAGNOSTICS changed=ROW_COUNT;
 RETURN changed;
END $$;
REVOKE ALL ON FUNCTION public.bulk_set_assignment_planned_date(uuid,uuid[],date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bulk_set_assignment_planned_date(uuid,uuid[],date) TO authenticated;
COMMIT;
