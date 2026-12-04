BEGIN;
-- A revenue posting must not block correcting the identity on an unissued IO.
-- Posted supplier costs, payments, amounts and issued agreements remain protected.
CREATE OR REPLACE FUNCTION public.vendor_io_replacement_identity_only(b jsonb,a jsonb)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT b->>'status' IN ('draft','generated') AND a->>'status'='draft'
 AND b->>'sent_at' IS NULL AND b->>'delivered_at' IS NULL AND b->>'approved_at' IS NULL
 AND NOT coalesce((b->>'is_superseded')::boolean,true)
 AND b->>'influencer_id' IS DISTINCT FROM a->>'influencer_id'
 AND (b-ARRAY['influencer_id','status','terms_text','terms_html','signing_document_html','usage_rights','exclusivity','special_payment_terms','compliance_country_code','attachment_url','generated_html_url','generated_pdf_url','document_generated_at','approval_token_hash','approval_token_expires_at','updated_by','updated_at'])=
     (a-ARRAY['influencer_id','status','terms_text','terms_html','signing_document_html','usage_rights','exclusivity','special_payment_terms','compliance_country_code','attachment_url','generated_html_url','generated_pdf_url','document_generated_at','approval_token_hash','approval_token_expires_at','updated_by','updated_at'])
 AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['terms_text','terms_html','signing_document_html','usage_rights','exclusivity','special_payment_terms','compliance_country_code','attachment_url','generated_html_url','generated_pdf_url','document_generated_at','approval_token_hash','approval_token_expires_at']) k WHERE a->>k IS NOT NULL)
 AND auth.uid() IS NOT NULL AND (has_permission('campaigns.write') OR has_permission('vendor_ios.write'))
 AND can_access_campaign_header((b->>'campaign_header_id')::uuid)
 AND NOT EXISTS(SELECT 1 FROM vendor_io_signatures WHERE vendor_io_id=(b->>'id')::uuid)
 AND EXISTS(SELECT 1 FROM campaign_influencers ci WHERE ci.id=(b->>'assignment_id')::uuid
   AND ci.influencer_id=(a->>'influencer_id')::uuid AND ci.campaign_header_id=(b->>'campaign_header_id')::uuid
   AND NOT assignment_vendor_payment_locked(ci.campaign_line_id)
   AND NOT EXISTS(SELECT 1 FROM tw_accounting_media_postings p JOIN creator_supplier_invoices i ON p.source_type='supplier_invoice' AND p.source_id=i.id WHERE p.status='posted' AND i.assignment_id=ci.id)
   AND NOT EXISTS(SELECT 1 FROM tw_accounting_cost_invoices i JOIN tw_accounting_journals j ON j.id=i.journal_id WHERE i.assignment_line_id=ci.campaign_line_id AND j.status='posted' AND i.status IN ('internal','supplier')))
 AND EXISTS(SELECT 1 FROM business_change_events e WHERE e.entity_id=(b->>'id')::uuid AND e.event_type='creator_replaced'
   AND e.actor_id=auth.uid() AND e.created_at>=transaction_timestamp()
   AND e.payload->>'previous_influencer_id'=b->>'influencer_id' AND e.payload->>'influencer_id'=a->>'influencer_id');
$$;
REVOKE ALL ON FUNCTION public.vendor_io_replacement_identity_only(jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE d text; needle text:=$n$IF TG_OP='UPDATE' AND before_row=after_row THEN RETURN NEW; END IF;$n$;
BEGIN
 SELECT pg_get_functiondef('public.guard_posted_campaign_edit()'::regprocedure) INTO d;
 IF position(needle IN d)=0 THEN RAISE EXCEPTION 'Unexpected posted edit guard'; END IF;
 IF position('public.vendor_io_replacement_identity_only(before_row,after_row)' IN d)=0 THEN
   d:=replace(d,needle,needle||E'\n IF TG_OP=''UPDATE'' AND TG_TABLE_NAME=''vendor_ios'' AND public.vendor_io_replacement_identity_only(before_row,after_row) THEN RETURN NEW; END IF;');
 END IF;
 EXECUTE d;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
