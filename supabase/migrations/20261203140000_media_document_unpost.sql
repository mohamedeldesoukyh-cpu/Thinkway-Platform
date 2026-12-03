BEGIN;
-- The posting queue selects documents, not campaigns. Keep the campaign lock
-- for serialization, but never expand the selection to other revenue/cost rows.
CREATE OR REPLACE FUNCTION public.media_unpost_document(p_company uuid,p_type text,p_id uuid,p_version integer,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE campaign uuid;
BEGIN
 IF NOT tw_accounting_can_manage() OR NOT (is_admin() OR has_permission('finance.write') OR has_permission('finance.override')) THEN
  RAISE EXCEPTION 'Accounting management and verified MFA required' USING ERRCODE='42501';
 END IF;
 PERFORM tw_accounting_media_source(p_company,p_type,p_id);
 FOR campaign IN SELECT campaign_id FROM media_source_campaigns(p_type,p_id) ORDER BY campaign_id LOOP
  IF NOT can_access_campaign_header(campaign) THEN RAISE EXCEPTION 'Campaign access required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('campaign-accounting:'||campaign::text,0));
 END LOOP;
 -- Existing writers enforce payment allocations, period, version, reversal,
 -- control-lock and accrual dependencies for this document, atomically.
 PERFORM tw_accounting_media_unpost(p_company,p_type,p_id,p_version,p_reason);
 RETURN jsonb_build_object('documents',jsonb_build_array(jsonb_build_object('id',p_id,'type',p_type)));
END $$;
REVOKE ALL ON FUNCTION public.media_unpost_document(uuid,text,uuid,integer,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.media_unpost_document(uuid,text,uuid,integer,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
