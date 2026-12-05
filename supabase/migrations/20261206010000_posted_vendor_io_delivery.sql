BEGIN;
-- Sending an existing IO does not revise its posted commercial inputs.
CREATE OR REPLACE FUNCTION public.vendor_io_delivery_only(b jsonb,a jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(
 b->>'status' IN ('generated','sent') AND a->>'status' IN ('generated','sent')
 AND (b->>'status'=a->>'status' OR a->>'status'='sent')
 AND b->>'approved_at' IS NULL AND a->>'approved_at' IS NULL
 AND NOT coalesce((b->>'is_superseded')::boolean,false)
 AND auth.uid() IS NOT NULL
 AND (has_permission('vendor_ios.write') OR has_permission('campaigns.write'))
 AND can_access_campaign_header((b->>'campaign_header_id')::uuid)
 AND NOT EXISTS(SELECT 1 FROM vendor_io_signatures WHERE vendor_io_id=(b->>'id')::uuid)
 AND (b-ARRAY['status','signing_document_html','sent_at','approval_token_hash','approval_token_expires_at','delivery_method','delivery_status','delivery_error','delivered_at','delivery_recipient','updated_by','updated_at'])=
     (a-ARRAY['status','signing_document_html','sent_at','approval_token_hash','approval_token_expires_at','delivery_method','delivery_status','delivery_error','delivered_at','delivery_recipient','updated_by','updated_at'])
 AND (b->>'status'='generated' OR b->>'signing_document_html' IS NULL
      OR a->>'signing_document_html' IS NOT DISTINCT FROM b->>'signing_document_html'),false);
$$;
-- A validated signature may finish the same IO after accounting is posted.
-- Evidence is inserted by the protected signing RPC before its status update.
CREATE OR REPLACE FUNCTION public.vendor_io_signed_completion_only(b jsonb,a jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(
 b->>'status' IN ('generated','sent') AND a->>'status'='approved'
 AND b->>'approved_at' IS NULL AND NOT coalesce((b->>'is_superseded')::boolean,false)
 AND (b-ARRAY['status','approved_at','approved_by_name','approved_by_email','approved_revision_number','approval_ip','approval_accessed_at','approval_token_consumed_hash','approval_token_hash','approval_token_expires_at','generated_pdf_url','rejection_reason','updated_at'])=
     (a-ARRAY['status','approved_at','approved_by_name','approved_by_email','approved_revision_number','approval_ip','approval_accessed_at','approval_token_consumed_hash','approval_token_hash','approval_token_expires_at','generated_pdf_url','rejection_reason','updated_at'])
 AND a->>'approval_token_hash' IS NULL AND a->>'approval_token_expires_at' IS NULL
 AND a->>'approval_token_consumed_hash' IS NOT DISTINCT FROM b->>'approval_token_hash'
 AND a->>'rejection_reason' IS NULL
 AND EXISTS(SELECT 1 FROM vendor_io_signatures s WHERE s.vendor_io_id=(b->>'id')::uuid
   AND s.revision_number=(b->>'revision_number')::integer
   AND a->>'approved_revision_number'=b->>'revision_number'
   AND s.source_html=coalesce(b->>'signing_document_html',b->>'terms_html')
   AND s.document_hash=encode(sha256(convert_to(s.source_html,'UTF8')),'hex')
   AND s.signer_name=a->>'approved_by_name'
   AND s.signer_email IS NOT DISTINCT FROM a->>'approved_by_email'
   AND s.signed_at=(a->>'approved_at')::timestamptz
   AND s.signed_pdf_path=a->>'generated_pdf_url'),false);
$$;
REVOKE ALL ON FUNCTION public.vendor_io_delivery_only(jsonb,jsonb),public.vendor_io_signed_completion_only(jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE d text; needle text:=$n$IF TG_OP='UPDATE' AND before_row=after_row THEN RETURN NEW; END IF;$n$;
BEGIN
 SELECT pg_get_functiondef('public.guard_posted_campaign_edit()'::regprocedure) INTO d;
 IF position(needle IN d)=0 THEN RAISE EXCEPTION 'Unexpected posted edit guard'; END IF;
 IF position('public.vendor_io_delivery_only(before_row,after_row)' IN d)=0 THEN
  d:=replace(d,needle,needle||E'\n IF TG_OP=''UPDATE'' AND TG_TABLE_NAME=''vendor_ios'' AND (public.vendor_io_delivery_only(before_row,after_row) OR public.vendor_io_signed_completion_only(before_row,after_row)) THEN RETURN NEW; END IF;');
 END IF;
 EXECUTE d;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
