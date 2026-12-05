\set ON_ERROR_STOP on
-- Development only: compare against the prior implementation in the same session.
CREATE TEMP TABLE lookup_test_anchor(id integer);
DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('public.tw_accounting_party_lookup(uuid,text,text,uuid)'::regprocedure) INTO d;
 EXECUTE replace(d,'public.tw_accounting_party_lookup(', 'pg_temp.previous_party_lookup(');
END $$;
\ir ../supabase/migrations/20261205160000_tw_accounting_fast_party_lookup.sql
BEGIN READ ONLY;
SET LOCAL statement_timeout='120s';
DO $$ DECLARE actor uuid; company uuid; kind text; q text; row jsonb; expected jsonb; actual jsonb; started timestamptz; BEGIN
 SELECT p.id INTO actor FROM profiles p JOIN roles r ON r.id=p.role_id WHERE r.slug='super_admin' AND p.is_active LIMIT 1;
 SELECT id INTO company FROM tw_accounting_companies ORDER BY id LIMIT 1;
 IF actor IS NULL OR company IS NULL THEN RAISE EXCEPTION 'Development accounting fixtures required'; END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 FOREACH kind IN ARRAY ARRAY['vendor','client'] LOOP
  expected:=pg_temp.previous_party_lookup(company,kind,'',NULL);
  started:=clock_timestamp();actual:=tw_accounting_party_lookup(company,kind,'',NULL);
  RAISE NOTICE '% lookup: % ms, % results',kind,extract(epoch from clock_timestamp()-started)*1000,jsonb_array_length(actual);
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION '% directory changed',kind; END IF;
  IF jsonb_array_length(actual)=0 THEN RAISE EXCEPTION 'Expected existing % fixtures',kind; END IF;
  row:=actual->0;
  FOREACH q IN ARRAY ARRAY[row->>'code',left(row->>'name',8),coalesce(row->>'username','no-such-party-lookup-test'),'no-such-party-lookup-test'] LOOP
   IF tw_accounting_party_lookup(company,kind,q,NULL) IS DISTINCT FROM pg_temp.previous_party_lookup(company,kind,q,NULL) THEN RAISE EXCEPTION 'Search results changed for % / %',kind,q; END IF;
  END LOOP;
  IF tw_accounting_party_lookup(company,kind,'',(row->>'id')::uuid) IS DISTINCT FROM pg_temp.previous_party_lookup(company,kind,'',(row->>'id')::uuid) THEN RAISE EXCEPTION 'Selected identity changed'; END IF;
 END LOOP;
 BEGIN
  PERFORM tw_accounting_party_lookup(company,'invalid','',NULL);
  RAISE EXCEPTION 'Invalid kind accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Invalid directory filters' THEN RAISE; END IF; END;
 PERFORM set_config('request.jwt.claim.sub','',true);
 PERFORM set_config('request.jwt.claims','{}',true);
 BEGIN
  PERFORM tw_accounting_party_lookup(company,'vendor','',NULL);
  RAISE EXCEPTION 'Anonymous access accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: vendor/client directory parity, code/name/username search, selected identity, no matches, invalid filters and access denial';
END $$;
ROLLBACK;
