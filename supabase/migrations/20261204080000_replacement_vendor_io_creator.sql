BEGIN;
-- Every revision path (including invoice regeneration) uses the current assignee.
CREATE OR REPLACE FUNCTION public.vendor_io_current_revision_creator() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
DECLARE a campaign_influencers%ROWTYPE; previous_creator uuid;
BEGIN
 SELECT * INTO a FROM campaign_influencers WHERE id=NEW.assignment_id;
 IF a.id IS NULL OR a.campaign_header_id IS DISTINCT FROM NEW.campaign_header_id THEN
   RAISE EXCEPTION 'Vendor IO assignment does not belong to this campaign.';
 END IF;
 IF NEW.replaces_vendor_io_id IS NOT NULL THEN
   SELECT influencer_id INTO previous_creator FROM vendor_ios WHERE id=NEW.replaces_vendor_io_id;
 END IF;
 IF NEW.influencer_id IS DISTINCT FROM a.influencer_id OR
    (previous_creator IS NOT NULL AND previous_creator IS DISTINCT FROM a.influencer_id) THEN
   IF NEW.status NOT IN ('draft','generated') OR NEW.approved_at IS NOT NULL OR NEW.sent_at IS NOT NULL THEN
     RAISE EXCEPTION 'A replacement creator requires a new unissued Vendor IO.';
   END IF;
   NEW.influencer_id:=a.influencer_id;
   NEW.terms_text:=NULL; NEW.terms_html:=NULL; NEW.signing_document_html:=NULL;
   NEW.usage_rights:=NULL; NEW.exclusivity:=NULL; NEW.special_payment_terms:=NULL;
   NEW.compliance_country_code:=NULL; NEW.attachment_url:=NULL;
   NEW.generated_html_url:=NULL; NEW.generated_pdf_url:=NULL; NEW.document_generated_at:=NULL;
   NEW.approval_token_hash:=NULL; NEW.approval_token_expires_at:=NULL;
   NEW.status:='draft';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS aa_vendor_io_current_revision_creator ON public.vendor_ios;
CREATE TRIGGER aa_vendor_io_current_revision_creator BEFORE INSERT ON public.vendor_ios
FOR EACH ROW EXECUTE FUNCTION public.vendor_io_current_revision_creator();

-- Called during replacement validation, then again after the approved scope is saved.
-- The IO operation is atomic; it never changes client invoices or payment entries.
CREATE OR REPLACE FUNCTION public.sync_replacement_vendor_io(p_line uuid,p_validate_only boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE l campaign_lines%ROWTYPE; a campaign_influencers%ROWTYPE; v vendor_ios%ROWTYPE; target uuid; new_id uuid;
BEGIN
 SELECT * INTO STRICT l FROM campaign_lines WHERE id=p_line FOR UPDATE;
 PERFORM assert_assignment_vendor_unpaid(p_line);
 SELECT * INTO STRICT a FROM campaign_influencers WHERE campaign_line_id=p_line
   AND merge_record_key='00000000-0000-0000-0000-000000000000' FOR UPDATE;
 target:=coalesce(l.vendor_io_id,nullif(l.metadata->>'pending_vendor_io_id','')::uuid);
 IF target IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO STRICT v FROM vendor_ios WHERE id=target FOR UPDATE;
 IF v.campaign_header_id IS DISTINCT FROM l.campaign_header_id OR v.assignment_id IS DISTINCT FROM a.id THEN
   RAISE EXCEPTION 'Vendor IO assignment linkage changed. Refresh before replacing the creator.';
 END IF;
 IF EXISTS(SELECT 1 FROM campaign_lines WHERE id<>p_line AND
   (vendor_io_id=target OR metadata->>'pending_vendor_io_id'=target::text)) OR
   EXISTS(SELECT 1 FROM vendor_io_lines WHERE vendor_io_id=target AND campaign_line_id<>p_line) THEN
   RAISE EXCEPTION 'Separate this assignment from the shared Vendor IO before replacing its creator.';
 END IF;
 PERFORM assert_vendor_io_reopenable(target);
 IF p_validate_only OR v.influencer_id=a.influencer_id THEN RETURN target; END IF;
 IF v.is_superseded THEN
   new_id:=regenerate_reopened_vendor_io(target);
 ELSIF v.status IN ('draft','generated') AND v.sent_at IS NULL AND v.delivered_at IS NULL AND v.approved_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM vendor_io_signatures WHERE vendor_io_id=v.id) THEN
   INSERT INTO business_change_events(event_type,reason_code,reason_detail,campaign_header_id,entity_type,entity_id,payload,actor_id)
   VALUES('creator_replaced','creator_replaced','Updated unissued Vendor IO to the approved replacement creator',l.campaign_header_id,'vendor_io',v.id,
     jsonb_build_object('previous_influencer_id',v.influencer_id,'influencer_id',a.influencer_id),auth.uid());
   UPDATE vendor_ios SET influencer_id=a.influencer_id,status='draft',terms_text=NULL,terms_html=NULL,
     amount=CASE WHEN l.metadata->>'vendor_native_cost'='true' THEN l.cost_received ELSE coalesce(l.cost_before_vat,l.cost,0) END,
     currency_code=CASE WHEN l.metadata->>'vendor_native_cost'='true' THEN l.cost_received_currency ELSE l.currency_code END,
     signing_document_html=NULL,usage_rights=NULL,exclusivity=NULL,special_payment_terms=NULL,compliance_country_code=NULL,
     attachment_url=NULL,generated_html_url=NULL,generated_pdf_url=NULL,document_generated_at=NULL,
     approval_token_hash=NULL,approval_token_expires_at=NULL,updated_by=auth.uid()
   WHERE id=v.id;
   new_id:=v.id;
 ELSE
   PERFORM reopen_vendor_ios_for_edit(l.campaign_header_id,ARRAY[v.id],'Creator replaced: prepare an IO for the current assignment');
   new_id:=regenerate_reopened_vendor_io(v.id);
 END IF;
 RETURN new_id;
END $$;
REVOKE ALL ON FUNCTION public.sync_replacement_vendor_io(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sync_replacement_vendor_io(uuid,boolean) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
