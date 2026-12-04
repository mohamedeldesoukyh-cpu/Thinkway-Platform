BEGIN;

-- A review warning does not rewrite an issued IO or unpost its journals.
-- Permit only this one-way lifecycle transition; every other stored field
-- (including snapshots, amounts, signatures and campaign identity) must match.
CREATE OR REPLACE FUNCTION public.client_io_revision_flag_only(before_row jsonb, after_row jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT coalesce(
   before_row->>'status' IN ('generated','sent','under_client_review','approved','rejected')
   AND after_row->>'status'='revision_required'
   AND after_row->>'is_superseded'='false'
   AND nullif(trim(after_row->>'lifecycle_reason_code'),'') IS NOT NULL
   AND nullif(trim(after_row->>'lifecycle_reason_detail'),'') IS NOT NULL
   AND nullif(after_row->>'lifecycle_changed_at','') IS NOT NULL
   AND (before_row-ARRAY['status','lifecycle_reason_code','lifecycle_reason_detail','lifecycle_changed_at','lifecycle_changed_by','updated_at'])
     = (after_row-ARRAY['status','lifecycle_reason_code','lifecycle_reason_detail','lifecycle_changed_at','lifecycle_changed_by','updated_at']), false);
$$;
REVOKE ALL ON FUNCTION public.client_io_revision_flag_only(jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

DO $$ DECLARE body text; anchor text := 'IF TG_OP=''UPDATE'' AND before_row=after_row THEN RETURN NEW; END IF;'; BEGIN
 SELECT pg_get_functiondef('public.guard_posted_campaign_edit()'::regprocedure) INTO body;
 IF strpos(body,anchor)=0 THEN RAISE EXCEPTION 'Posted campaign guard changed; review migration'; END IF;
 IF strpos(body,'public.client_io_revision_flag_only(before_row,after_row)')=0 THEN
   body:=replace(body,anchor,anchor || E'\n IF TG_OP=''UPDATE'' AND TG_TABLE_NAME=''client_ios''\n AND public.client_io_revision_flag_only(before_row,after_row) THEN RETURN NEW; END IF;');
   EXECUTE body;
 END IF;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
