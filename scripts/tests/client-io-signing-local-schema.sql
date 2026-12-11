-- Disposable local integration schema, after vendor signing schema.
DO $$ BEGIN IF current_database()<>'signing_review' THEN RAISE EXCEPTION 'Local signing_review database required'; END IF; END $$;
CREATE TABLE public.clients(id uuid PRIMARY KEY,document_number text,name text);
CREATE TABLE public.brands(id uuid PRIMARY KEY,client_id uuid REFERENCES public.clients,document_number text,name text);
ALTER TABLE public.campaign_headers ADD COLUMN client_id uuid REFERENCES public.clients, ADD COLUMN brand_id uuid REFERENCES public.brands, ADD COLUMN document_number text;
CREATE TABLE public.client_users(client_id uuid REFERENCES public.clients,profile_id uuid REFERENCES auth.users,access_role text);
CREATE TABLE public.client_ios(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),campaign_header_id uuid REFERENCES public.campaign_headers,client_id uuid REFERENCES public.clients,
 document_number text,status text,revision_number integer NOT NULL DEFAULT 0,is_superseded boolean DEFAULT false,
 terms_html text,terms_text text,billing_terms text,assignment_snapshot jsonb,
 approval_token_hash text,approval_token_consumed_hash text,approval_token_expires_at timestamptz,
 approved_at timestamptz,approved_by_name text,approved_by_email text,approved_revision_number integer,
 approval_ip inet,approval_accessed_at timestamptz,generated_pdf_url text,updated_at timestamptz
);
CREATE FUNCTION public.clear_io_approval_token_on_supersede() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.is_superseded AND NOT OLD.is_superseded THEN NEW.approval_token_consumed_hash:=NEW.approval_token_hash; NEW.approval_token_hash:=NULL; END IF; RETURN NEW; END $$;
CREATE TRIGGER client_ios_clear_approval_token_on_supersede BEFORE UPDATE OF is_superseded ON public.client_ios FOR EACH ROW EXECUTE FUNCTION clear_io_approval_token_on_supersede();
