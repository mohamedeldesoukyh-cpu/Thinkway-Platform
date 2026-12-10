BEGIN;
ALTER TABLE public.creator_supplier_invoices ADD COLUMN IF NOT EXISTS cr_number text;
ALTER TABLE public.creator_supplier_invoices ADD COLUMN IF NOT EXISTS vat_number text;
ALTER TABLE public.creator_supplier_invoices ADD COLUMN IF NOT EXISTS supplier_email text;

-- Respect the selected contracting party; bank clearing never erases identity.
CREATE OR REPLACE FUNCTION public.sync_bank_creator_email() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
DECLARE contact text:=nullif(btrim(NEW.aaib_details->>'aaib_email'),''); legal text:=nullif(btrim(NEW.beneficiary_name),'');
 creator public.influencers; represented boolean; patch jsonb:='{}';
BEGIN
 SELECT * INTO creator FROM public.influencers WHERE id=NEW.influencer_id FOR UPDATE;
 represented:=coalesce((creator.metadata->>'has_management_agency')::boolean, nullif(creator.metadata->>'agency_name','') IS NOT NULL OR nullif(creator.management_agency,'') IS NOT NULL);
 IF contact IS NOT NULL AND (TG_OP='INSERT' OR contact IS DISTINCT FROM nullif(btrim(OLD.aaib_details->>'aaib_email'),'')) THEN
  IF represented THEN patch:=patch||jsonb_build_object('agency_email',contact);
  ELSE UPDATE public.influencers SET email=contact WHERE id=creator.id AND email IS DISTINCT FROM contact; END IF;
 END IF;
 IF legal IS NOT NULL AND (TG_OP='INSERT' OR legal IS DISTINCT FROM nullif(btrim(OLD.beneficiary_name),'')) THEN
  IF represented THEN patch:=patch||jsonb_build_object('agency_name',legal);
  ELSE UPDATE public.influencers SET legal_name=legal WHERE id=creator.id AND legal_name IS DISTINCT FROM legal; END IF;
 END IF;
 IF patch<>'{}'::jsonb THEN UPDATE public.influencers SET metadata=coalesce(metadata,'{}')||patch WHERE id=creator.id AND NOT coalesce(metadata,'{}') @> patch; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sync_bank_creator_email ON public.influencer_bank_accounts;
CREATE TRIGGER sync_bank_creator_email AFTER INSERT OR UPDATE OF aaib_details,beneficiary_name ON public.influencer_bank_accounts FOR EACH ROW EXECUTE FUNCTION public.sync_bank_creator_email();

CREATE OR REPLACE FUNCTION public.prepare_creator_shared_email() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
DECLARE represented boolean:=coalesce((NEW.metadata->>'has_management_agency')::boolean,nullif(NEW.metadata->>'agency_name','') IS NOT NULL OR nullif(NEW.management_agency,'') IS NOT NULL);
BEGIN
 NEW.email:=nullif(btrim(NEW.email),'');
 IF NOT represented THEN NEW.payment_details:=coalesce(NEW.payment_details,'{}')||jsonb_build_object('aaib_email',coalesce(NEW.email,'')); END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.sync_creator_shared_email() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
DECLARE represented boolean:=coalesce((NEW.metadata->>'has_management_agency')::boolean,nullif(NEW.metadata->>'agency_name','') IS NOT NULL OR nullif(NEW.management_agency,'') IS NOT NULL);
BEGIN
 UPDATE public.influencer_platform_accounts SET contact_email=NEW.email,field_sources=coalesce(field_sources,'{}')||'{"contact_email":"manual"}' WHERE influencer_id=NEW.id AND contact_email IS DISTINCT FROM NEW.email;
 IF NOT represented THEN UPDATE public.influencer_bank_accounts SET aaib_details=coalesce(aaib_details,'{}')||jsonb_build_object('aaib_email',coalesce(NEW.email,'')) WHERE influencer_id=NEW.id AND coalesce(aaib_details->>'aaib_email','') IS DISTINCT FROM coalesce(NEW.email,''); END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.sync_creator_representative_email() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
DECLARE contact text; represented boolean:=coalesce((NEW.metadata->>'has_management_agency')::boolean,nullif(NEW.metadata->>'agency_name','') IS NOT NULL OR nullif(NEW.management_agency,'') IS NOT NULL);
BEGIN
 contact:=CASE WHEN represented THEN nullif(btrim(NEW.metadata->>'agency_email'),'') ELSE NEW.email END;
 IF contact IS NOT NULL THEN
  UPDATE public.influencers SET payment_details=coalesce(payment_details,'{}')||jsonb_build_object('aaib_email',contact) WHERE id=NEW.id AND payment_details->>'aaib_email' IS DISTINCT FROM contact;
  UPDATE public.influencer_bank_accounts SET aaib_details=coalesce(aaib_details,'{}')||jsonb_build_object('aaib_email',contact) WHERE influencer_id=NEW.id AND aaib_details->>'aaib_email' IS DISTINCT FROM contact;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sync_creator_representative_email AFTER UPDATE OF metadata ON public.influencers FOR EACH ROW
WHEN (OLD.metadata IS DISTINCT FROM NEW.metadata) EXECUTE FUNCTION public.sync_creator_representative_email();
COMMIT;
