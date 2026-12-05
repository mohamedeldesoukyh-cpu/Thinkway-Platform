BEGIN;
-- The settlement helper has five explicit arguments at its API call site.
-- Defaults made existing three-argument posting calls ambiguous in PostgreSQL.
DO $$ DECLARE d text;
BEGIN
 SELECT pg_get_functiondef('public.tw_accounting_media_source(uuid,text,uuid,uuid,uuid)'::regprocedure) INTO d;
 d:=replace(d,' DEFAULT NULL::uuid','');
 DROP FUNCTION public.tw_accounting_media_source(uuid,text,uuid,uuid,uuid);
 EXECUTE d;
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_media_source(uuid,text,uuid,uuid,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.tw_accounting_media_source(uuid,text,uuid,uuid,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
