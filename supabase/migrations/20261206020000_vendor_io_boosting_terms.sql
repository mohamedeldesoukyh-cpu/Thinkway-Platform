BEGIN;
ALTER TABLE public.vendor_ios ADD COLUMN IF NOT EXISTS boosting_terms text CHECK (length(boosting_terms)<=2000);
COMMENT ON COLUMN public.vendor_ios.boosting_terms IS 'IO-only boosting override. NULL derives from linked assignment deliverables.';

CREATE OR REPLACE FUNCTION public.vendor_io_unissued_terms_only(b jsonb,a jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(
 b->>'status' IN ('draft','generated') AND a->>'status'=b->>'status'
 AND b->>'sent_at' IS NULL AND b->>'delivered_at' IS NULL AND b->>'approved_at' IS NULL
 AND NOT coalesce((b->>'is_superseded')::boolean,true)
 AND auth.uid() IS NOT NULL AND has_permission('vendor_ios.write')
 AND can_access_campaign_header((b->>'campaign_header_id')::uuid)
 AND NOT EXISTS(SELECT 1 FROM vendor_io_signatures WHERE vendor_io_id=(b->>'id')::uuid)
 AND (b-ARRAY['usage_rights','boosting_terms','exclusivity','special_payment_terms','compliance_country_code','terms_text','terms_html','signing_document_html','generated_html_url','generated_pdf_url','updated_by','updated_at'])=
     (a-ARRAY['usage_rights','boosting_terms','exclusivity','special_payment_terms','compliance_country_code','terms_text','terms_html','signing_document_html','generated_html_url','generated_pdf_url','updated_by','updated_at'])
 AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['terms_html','signing_document_html','generated_html_url','generated_pdf_url']) k
   WHERE a->>k IS NOT NULL AND a->>k IS DISTINCT FROM b->>k),false);
$$;
REVOKE ALL ON FUNCTION public.vendor_io_unissued_terms_only(jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- Issued evidence is immutable; new revisions retain explicit terms for the same creator.
CREATE OR REPLACE FUNCTION public.vendor_io_boosting_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.replaces_vendor_io_id IS NOT NULL AND NEW.boosting_terms IS NULL THEN
     SELECT boosting_terms INTO NEW.boosting_terms FROM vendor_ios
       WHERE id=NEW.replaces_vendor_io_id AND influencer_id=NEW.influencer_id;
   END IF;
   RETURN NEW;
 END IF;
 IF NEW.influencer_id IS DISTINCT FROM OLD.influencer_id THEN NEW.boosting_terms:=NULL; END IF;
 IF ROW(NEW.boosting_terms,NEW.usage_rights,NEW.exclusivity,NEW.special_payment_terms,NEW.compliance_country_code,NEW.terms_text)
    IS DISTINCT FROM ROW(OLD.boosting_terms,OLD.usage_rights,OLD.exclusivity,OLD.special_payment_terms,OLD.compliance_country_code,OLD.terms_text) THEN
   IF OLD.status NOT IN ('draft','generated') OR OLD.sent_at IS NOT NULL OR OLD.delivered_at IS NOT NULL
      OR OLD.approved_at IS NOT NULL OR OLD.is_superseded
      OR EXISTS(SELECT 1 FROM vendor_io_signatures WHERE vendor_io_id=OLD.id) THEN
     RAISE EXCEPTION 'Issued IO terms are protected. Create a revision to change them.' USING ERRCODE='23514';
   END IF;
   NEW.terms_html:=NULL; NEW.generated_html_url:=NULL; NEW.generated_pdf_url:=NULL;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ab_vendor_io_boosting_guard ON public.vendor_ios;
CREATE TRIGGER ab_vendor_io_boosting_guard BEFORE INSERT OR UPDATE ON public.vendor_ios
FOR EACH ROW EXECUTE FUNCTION public.vendor_io_boosting_guard();

DO $$ DECLARE d text; needle text:=$n$IF TG_OP='UPDATE' AND before_row=after_row THEN RETURN NEW; END IF;$n$;
BEGIN
 SELECT pg_get_functiondef('public.guard_posted_campaign_edit()'::regprocedure) INTO d;
 IF position(needle IN d)=0 THEN RAISE EXCEPTION 'Unexpected posted edit guard'; END IF;
 IF position('public.vendor_io_unissued_terms_only(before_row,after_row)' IN d)=0 THEN
  d:=replace(d,needle,needle||E'\n IF TG_OP=''UPDATE'' AND TG_TABLE_NAME=''vendor_ios'' AND public.vendor_io_unissued_terms_only(before_row,after_row) THEN RETURN NEW; END IF;');
 END IF;
 EXECUTE d;
 SELECT pg_get_functiondef('public.guard_vendor_io_paid_commercials()'::regprocedure) INTO d;
 IF position('public.vendor_io_unissued_terms_only' IN d)=0 THEN
   IF position(E'BEGIN\n' IN d)=0 THEN RAISE EXCEPTION 'Unexpected paid IO guard'; END IF;
   EXECUTE replace(d,E'BEGIN\n',E'BEGIN\n IF TG_OP=''UPDATE'' AND public.vendor_io_unissued_terms_only(to_jsonb(OLD),to_jsonb(NEW)) THEN RETURN NEW; END IF;\n');
 END IF;
 SELECT pg_get_functiondef('public.vendor_io_replacement_identity_only(jsonb,jsonb)'::regprocedure) INTO d;
 IF position('boosting_terms' IN d)=0 THEN
   IF position('''usage_rights''' IN d)=0 THEN RAISE EXCEPTION 'Unexpected identity guard'; END IF;
   EXECUTE replace(d,'''usage_rights''','''usage_rights'',''boosting_terms''');
 END IF;
 SELECT pg_get_functiondef('public.sync_replacement_vendor_io(uuid,boolean)'::regprocedure) INTO d;
 IF position('boosting_terms' IN d)=0 THEN
   IF position('usage_rights=NULL' IN d)=0 THEN RAISE EXCEPTION 'Unexpected replacement reset'; END IF;
   EXECUTE replace(d,'usage_rights=NULL','boosting_terms=NULL,usage_rights=NULL');
 END IF;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
