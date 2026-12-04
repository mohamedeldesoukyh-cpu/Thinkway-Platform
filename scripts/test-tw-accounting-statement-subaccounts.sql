-- Development only: all fixtures and document counters roll back.
BEGIN;
DO $$ DECLARE actor uuid;c uuid;j uuid;v integer;r jsonb;q jsonb;a uuid;b uuid;n integer;BEGIN
 SELECT p.id INTO actor FROM profiles p JOIN roles r ON r.id=p.role_id WHERE r.slug='super_admin' AND p.is_active LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2')::text,true);
 SET LOCAL ROLE authenticated;
 c:=tw_accounting_create_company('QA subaccount statement rollback','EG','EGP','2026-01-01','[{"code":"100000","name":"Assets","parent":null,"type":"Asset","normal":"Debit","kind":"Group"},{"code":"112001","name":"Banks","parent":"100000","type":"Asset","normal":"Debit","kind":"Posting"},{"code":"111001","name":"Cash","parent":"100000","type":"Asset","normal":"Debit","kind":"Posting"}]');
 SELECT to_jsonb(x),version INTO r,v FROM tw_accounting_accounts x WHERE company_id=c AND code='112001';
 PERFORM tw_accounting_account_save(r||'{"has_auxiliary":true}',v,'[{"number":1,"name":"Bank A"},{"number":2,"name":"Bank B"}]');
 SELECT id INTO a FROM tw_accounting_auxiliaries WHERE company_id=c AND number=1;
 SELECT id INTO b FROM tw_accounting_auxiliaries WHERE company_id=c AND number=2;
 FOR n IN 1..3 LOOP
 j:=gen_random_uuid();
 PERFORM tw_accounting_save_entry(j,c,CASE n WHEN 1 THEN '2026-01-15'::date ELSE '2026-02-15'::date END,'','Subaccount test',NULL,'manual',jsonb_build_array(jsonb_build_object('account','112001','auxiliaryId',CASE n WHEN 3 THEN b ELSE a END,'description','Bank movement','debit','100','credit','0'),jsonb_build_object('account','111001','description','Offset','debit','0','credit','100')));
 PERFORM tw_accounting_post_journal(j,c,(SELECT version FROM tw_accounting_journals WHERE id=j));
 END LOOP;
 q:=tw_accounting_statement_filtered(c,'2026-02-01','2026-12-31','112001');
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(q->'rows') x WHERE x->>'entered_description' IS DISTINCT FROM 'Bank movement') THEN RAISE EXCEPTION 'Manual JV narration was changed';END IF;
 IF (q->>'count')::integer<>2 OR jsonb_array_length(q->'auxiliaries')<>2 THEN RAISE EXCEPTION 'Missing subaccount totals';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(q->'rows') x WHERE x->>'subaccount_id' IS NULL) THEN RAISE EXCEPTION 'Rows lost stable identity';END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(q->'auxiliaries') x WHERE x->>'id'=a::text AND x->>'code'='1' AND (x->>'opening')::numeric=100 AND (x->>'closing')::numeric=200) THEN RAISE EXCEPTION 'Bank A opening or code incorrect';END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(q->'auxiliaries') x WHERE x->>'id'=b::text AND x->>'code'='2' AND (x->>'opening')::numeric=0 AND (x->>'closing')::numeric=100) THEN RAISE EXCEPTION 'Bank B opening or code incorrect';END IF;
 q:=tw_accounting_statement_filtered(c,'2026-02-01','2026-12-31','112001',p_auxiliary=>a);
 IF (q->>'count')::integer<>1 OR jsonb_array_length(q->'auxiliaries')<>1 THEN RAISE EXCEPTION 'Selected subaccount filter leaked';END IF;
 RAISE NOTICE 'PASS separate subaccount IDs, codes, opening balances and selected auxiliary filtering';
END $$;
ROLLBACK;
