BEGIN;
CREATE OR REPLACE FUNCTION public.vendor_io_manual_acceptance_can_undo(p_io uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS (
   SELECT 1 FROM vendor_ios v WHERE v.id=p_io AND v.status='approved' AND NOT v.is_superseded
   AND auth.uid() IS NOT NULL AND (has_permission('campaigns.write') OR has_permission('vendor_ios.write'))
   AND can_access_campaign_header(v.campaign_header_id)
   AND NOT EXISTS(SELECT 1 FROM vendor_io_signatures s WHERE s.vendor_io_id=v.id)
   AND EXISTS(SELECT 1 FROM io_notifications n WHERE n.io_type='vendor' AND n.io_id=v.id
     AND n.event_type='vendor_io_approved' AND n.payload->>'notification_kind'='manual_approval_recorded'
     AND (n.payload->>'approved_at')::timestamptz=v.approved_at)
 );
$$;
CREATE OR REPLACE FUNCTION public.vendor_io_manual_acceptance_eligibility(p_ios uuid[]) RETURNS TABLE(io_id uuid,eligible boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
 SELECT id,vendor_io_manual_acceptance_can_undo(id) FROM unnest(p_ios) id;
$$;
CREATE OR REPLACE FUNCTION public.undo_vendor_io_manual_acceptance(p_io uuid,p_campaign uuid,p_approved_at timestamptz,p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v vendor_ios%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR NOT (has_permission('campaigns.write') OR has_permission('vendor_ios.write'))
 OR NOT can_access_campaign_header(p_campaign) THEN RAISE EXCEPTION 'Vendor IO write access required' USING ERRCODE='42501'; END IF;
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'Enter a reason (3–500 characters)'; END IF;
 SELECT * INTO v FROM vendor_ios WHERE id=p_io AND campaign_header_id=p_campaign FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vendor IO not found'; END IF;
 IF p_approved_at IS NULL OR v.approved_at IS DISTINCT FROM p_approved_at THEN RAISE EXCEPTION 'Acceptance changed. Refresh before undoing.' USING ERRCODE='40001'; END IF;
 IF NOT vendor_io_manual_acceptance_can_undo(p_io) THEN RAISE EXCEPTION 'Only a current manual acceptance can be undone. Signed approvals remain protected.'; END IF;
 INSERT INTO io_notifications(io_type,io_id,event_type,payload)
 VALUES('vendor',p_io,'io_pending_approval',jsonb_build_object('notification_kind','manual_approval_undone','reason',btrim(p_reason),
   'actor_id',auth.uid(),'previous_approved_at',v.approved_at,'previous_approved_by_name',v.approved_by_name,
   'previous_approved_by_email',v.approved_by_email,'revision',v.revision_number));
 UPDATE vendor_ios SET status='sent',approved_at=NULL,approved_by_name=NULL,approved_by_email=NULL,
   approved_revision_number=NULL,approval_token_hash=NULL,approval_token_expires_at=NULL,updated_by=auth.uid(),updated_at=now()
 WHERE id=p_io;
END $$;
REVOKE ALL ON FUNCTION public.vendor_io_manual_acceptance_can_undo(uuid),public.vendor_io_manual_acceptance_eligibility(uuid[]),public.undo_vendor_io_manual_acceptance(uuid,uuid,timestamptz,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.vendor_io_manual_acceptance_can_undo(uuid),public.vendor_io_manual_acceptance_eligibility(uuid[]),public.undo_vendor_io_manual_acceptance(uuid,uuid,timestamptz,text) TO authenticated;
-- Correcting a manual acceptance does not change any posted commercial inputs.
CREATE OR REPLACE FUNCTION public.vendor_io_manual_acceptance_undo_only(b jsonb,a jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT b->>'status'='approved' AND a->>'status'='sent'
 AND a->>'approved_at' IS NULL AND a->>'approved_by_name' IS NULL AND a->>'approved_by_email' IS NULL
 AND a->>'approved_revision_number' IS NULL AND a->>'approval_token_hash' IS NULL AND a->>'approval_token_expires_at' IS NULL
 AND a->>'updated_by'=auth.uid()::text
 AND (b-ARRAY['status','approved_at','approved_by_name','approved_by_email','approved_revision_number','approval_token_hash','approval_token_expires_at','updated_by','updated_at'])=
     (a-ARRAY['status','approved_at','approved_by_name','approved_by_email','approved_revision_number','approval_token_hash','approval_token_expires_at','updated_by','updated_at'])
 AND vendor_io_manual_acceptance_can_undo((b->>'id')::uuid)
 AND EXISTS(SELECT 1 FROM io_notifications n WHERE n.io_id=(b->>'id')::uuid AND n.io_type='vendor'
   AND n.event_type='io_pending_approval' AND n.payload->>'notification_kind'='manual_approval_undone'
   AND n.payload->>'actor_id'=auth.uid()::text AND (n.payload->>'previous_approved_at')::timestamptz=(b->>'approved_at')::timestamptz
   AND length(btrim(n.payload->>'reason'))>=3 AND n.created_at=now());
$$;
REVOKE ALL ON FUNCTION public.vendor_io_manual_acceptance_undo_only(jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.vendor_io_undone_acceptance_delivery_only(b jsonb,a jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT b->>'status'='sent' AND a->>'status'='sent' AND b->>'approved_at' IS NULL AND a->>'approved_at' IS NULL
 AND coalesce((b->>'is_superseded')::boolean,false)=false
 AND auth.uid() IS NOT NULL AND (has_permission('vendor_ios.write') OR has_permission('campaigns.write'))
 AND can_access_campaign_header((b->>'campaign_header_id')::uuid)
 AND NOT EXISTS(SELECT 1 FROM vendor_io_signatures WHERE vendor_io_id=(b->>'id')::uuid)
 AND (b-ARRAY['signing_document_html','sent_at','approval_token_hash','approval_token_expires_at','delivery_method','delivery_status','delivery_error','delivered_at','delivery_recipient','updated_by','updated_at'])=
     (a-ARRAY['signing_document_html','sent_at','approval_token_hash','approval_token_expires_at','delivery_method','delivery_status','delivery_error','delivered_at','delivery_recipient','updated_by','updated_at'])
 AND (a->>'signing_document_html' IS NOT DISTINCT FROM b->>'signing_document_html'
   OR a->>'signing_document_html'=coalesce(nullif(b->>'signing_document_html',''),b->>'terms_html'))
 AND EXISTS(SELECT 1 FROM io_notifications WHERE io_id=(b->>'id')::uuid AND io_type='vendor'
   AND event_type='io_pending_approval' AND payload->>'notification_kind'='manual_approval_undone');
$$;
REVOKE ALL ON FUNCTION public.vendor_io_undone_acceptance_delivery_only(jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE d text; needle text:=$n$IF TG_OP='UPDATE' AND before_row=after_row THEN RETURN NEW; END IF;$n$;
BEGIN
 SELECT pg_get_functiondef('public.guard_posted_campaign_edit()'::regprocedure) INTO d;
 IF position(needle IN d)=0 THEN RAISE EXCEPTION 'Unexpected posted edit guard'; END IF;
 IF position('public.vendor_io_manual_acceptance_undo_only(before_row,after_row)' IN d)=0 THEN
   d:=replace(d,needle,needle||E'\n IF TG_OP=''UPDATE'' AND TG_TABLE_NAME=''vendor_ios'' AND public.vendor_io_manual_acceptance_undo_only(before_row,after_row) THEN RETURN NEW; END IF;');
 END IF;
 IF position('public.vendor_io_undone_acceptance_delivery_only(before_row,after_row)' IN d)=0 THEN
   d:=replace(d,'public.vendor_io_manual_acceptance_undo_only(before_row,after_row)','(public.vendor_io_manual_acceptance_undo_only(before_row,after_row) OR public.vendor_io_undone_acceptance_delivery_only(before_row,after_row))');
 END IF;
 EXECUTE d;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
