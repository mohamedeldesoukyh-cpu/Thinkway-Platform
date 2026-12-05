BEGIN;
DO $$ DECLARE body text; needle text := 'j.resume_status=''posted'''; BEGIN
 SELECT pg_get_functiondef('public.tw_accounting_post_journal(uuid,uuid,integer)'::regprocedure) INTO STRICT body;
 IF position(needle IN body)=0 THEN RAISE EXCEPTION 'Journal posting guard changed; review before patching'; END IF;
 body:=replace(body,needle,'j.resume_status IS NOT DISTINCT FROM ''posted''');
 EXECUTE body;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
