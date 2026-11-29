BEGIN;
-- Keep commercial writes under the caller's RLS. Only synchronize derived terms
-- through a narrow helper; never grant direct payment-table writes.
CREATE FUNCTION public.sync_creator_terms_from_assignment(p_assignment uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a campaign_influencers%ROWTYPE;
BEGIN
 SELECT * INTO STRICT a FROM campaign_influencers WHERE id=p_assignment FOR UPDATE;
 IF auth.uid() IS NULL OR NOT (has_permission('campaigns.write') OR has_permission('campaigns.admin') OR has_permission('approvals.decide')) OR NOT can_access_campaign_header(a.campaign_header_id) THEN
  RAISE EXCEPTION 'You do not have permission to change this assignment.';
 END IF;
 IF EXISTS(SELECT 1 FROM creator_payment_entries WHERE assignment_id=a.id AND status IN ('paid','exported') AND cleared_at IS NULL) THEN
  RAISE EXCEPTION 'Recorded or pending vendor payments must remain unchanged.';
 END IF;
 UPDATE creator_payment_terms SET fee=a.cost_before_vat,vat=a.cost_vat_percent,updated_at=now(),updated_by=auth.uid() WHERE assignment_id=a.id;
END $$;
REVOKE ALL ON FUNCTION public.sync_creator_terms_from_assignment(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sync_creator_terms_from_assignment(uuid) TO authenticated;
DO $$ DECLARE s text;n text; BEGIN
 s:=pg_get_functiondef('public.apply_assignment_commercial_cost(uuid,jsonb)'::regprocedure);
 n:=replace(s,'UPDATE creator_payment_terms SET fee=(SELECT cost_before_vat FROM campaign_influencers WHERE id=assignment_row.id),vat=rate,updated_at=now(),updated_by=auth.uid() WHERE assignment_id=assignment_row.id;','PERFORM public.sync_creator_terms_from_assignment(assignment_row.id);');
 IF n=s THEN RAISE EXCEPTION 'Unexpected commercial cost function'; END IF;
 EXECUTE n;
END $$;
COMMIT;
