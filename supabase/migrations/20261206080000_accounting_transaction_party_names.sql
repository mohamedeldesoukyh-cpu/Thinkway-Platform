BEGIN;
-- Presentation only: all consumers use the same current contracting-party name.
CREATE OR REPLACE FUNCTION public.tw_accounting_vendor_display_name(p_metadata jsonb,p_management text,p_legal text,p_display text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE managed boolean; name text;
BEGIN
 managed:=CASE WHEN jsonb_typeof(p_metadata->'has_management_agency')='boolean' THEN (p_metadata->>'has_management_agency')::boolean ELSE coalesce(p_metadata->>'agency_name','')<>'' OR coalesce(p_management,'')<>'' END;
 IF managed THEN RETURN coalesce(nullif(btrim(p_metadata->>'agency_name'),''),'Agency name not provided');END IF;
 name:=coalesce(nullif(btrim(p_legal),''),p_display,'');
 name:=regexp_replace(name,'\s*[•·]\s*Instagram\s+photos\s+and\s+videos\s*$','','i');
 name:=regexp_replace(name,'\s*[•·|]\s*(Instagram|YouTube|TikTok|Facebook|Snapchat|LinkedIn)\s*$','','i');
 name:=regexp_replace(name,'\s*\([[:space:]]*@[a-zA-Z0-9._]+[[:space:]]*\)','','g');
 name:=regexp_replace(name,'\s+@[a-zA-Z0-9._]+\s*$','','g');
 RETURN btrim(name);
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_vendor_display_name(jsonb,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.tw_accounting_vendor_display_name(jsonb,text,text,text) TO authenticated,service_role;

DO $patch$
DECLARE definition text; old_name text;
BEGIN
 SELECT pg_get_functiondef('public.tw_accounting_party_lookup(uuid,text,text,uuid)'::regprocedure) INTO definition;
 old_name:=$old$CASE WHEN m.managed THEN coalesce(nullif(btrim(i.metadata->>'agency_name'),''),'Agency name not provided') ELSE coalesce(nullif(i.legal_name,''),i.display_name,i.document_number) END$old$;
 IF position(old_name IN definition)=0 THEN RAISE EXCEPTION 'Unexpected party lookup definition';END IF;
 EXECUTE replace(definition,old_name,'tw_accounting_vendor_display_name(i.metadata,i.management_agency,i.legal_name,coalesce(i.display_name,i.document_number))');

 SELECT pg_get_viewdef('public.tw_accounting_voucher_register'::regclass,true) INTO definition;
 IF position('s.party_name,' IN definition)=0 THEN RAISE EXCEPTION 'Unexpected voucher register definition';END IF;
 definition:=replace(definition,'s.party_name,',$name$CASE WHEN s.vendor_id IS NOT NULL THEN coalesce((SELECT tw_accounting_vendor_display_name(i.metadata,i.management_agency,i.legal_name,i.display_name) FROM influencers i WHERE i.id=s.vendor_id),s.party_name) ELSE s.party_name END AS party_name,$name$);
 EXECUTE 'CREATE OR REPLACE VIEW public.tw_accounting_voucher_register WITH(security_invoker=true) AS '||definition;

 SELECT pg_get_functiondef('public.tw_accounting_statement_filtered(uuid,date,date,text,text,uuid,text,integer,uuid,jsonb)'::regprocedure) INTO definition;
 old_name:=$old$(SELECT coalesce(nullif(legal_name,''),display_name) FROM influencers$old$;
 IF position(old_name IN definition)=0 OR position('(SELECT number::text' IN definition)=0 THEN RAISE EXCEPTION 'Unexpected statement identity definition';END IF;
 definition:=replace(definition,old_name,'(SELECT tw_accounting_vendor_display_name(metadata,management_agency,legal_name,display_name) FROM influencers');
 definition:=replace(definition,$old$(SELECT number::text||' · '||name FROM tw_accounting_auxiliaries WHERE id=l.auxiliary_id)$old$,$name$(SELECT ax.number::text||' · '||coalesce((SELECT tw_accounting_vendor_display_name(i.metadata,i.management_agency,i.legal_name,i.display_name) FROM influencers i WHERE i.id=coalesce(l.vendor_id,ax.vendor_id)),ax.name) FROM tw_accounting_auxiliaries ax WHERE ax.id=l.auxiliary_id)$name$);
 EXECUTE definition;
END $patch$;
NOTIFY pgrst,'reload schema';
COMMIT;
