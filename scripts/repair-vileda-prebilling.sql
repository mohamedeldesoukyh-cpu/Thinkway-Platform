-- Explicitly authorized repair of existing production records; not a smoke test.
-- Capture an external snapshot before execution. Run with ON_ERROR_STOP.
BEGIN;
SET LOCAL lock_timeout='10s';
\ir repair-shared-prebilling-helper.sql
DO $$ DECLARE actor uuid;BEGIN
 SELECT p.id INTO STRICT actor FROM profiles p JOIN roles r ON r.id=p.role_id
 WHERE p.id='cbeee142-8091-4057-bef8-2f62964e115b' AND p.is_active AND r.slug='super_admin';
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2')::text,true);
 IF (SELECT count(*) FROM tw_accounting_journals WHERE company_id='ffb50378-b70e-4d15-b837-b183ead87ba6'
 AND (id,voucher_number) IN (
 ('75fd2551-b2b1-4e82-8b09-0458c2f382c4'::uuid,'JV-2026-000141'),
 ('3daf7f70-dbf5-44c0-b158-bc96cdb7caf6'::uuid,'JV-2026-000152'),
 ('9ed88c7c-12c2-48e0-a7bd-29882fc38983'::uuid,'JV-2026-000300'),
 ('03571068-6086-41e8-8305-5f479ddc9b9f'::uuid,'JV-2026-000303')))<>4 THEN RAISE EXCEPTION 'Unexpected production identity';END IF;
 PERFORM pg_temp.rehome_prebilling('90081ffd-ca48-4370-9f32-118980fff11b',ARRAY['75fd2551-b2b1-4e82-8b09-0458c2f382c4','3daf7f70-dbf5-44c0-b158-bc96cdb7caf6']::uuid[]);
 IF (SELECT sum(credit) FROM tw_accounting_journal_lines WHERE journal_id='75fd2551-b2b1-4e82-8b09-0458c2f382c4' AND account_code='221001')<>110000.01
 OR (SELECT sum(credit) FROM tw_accounting_journal_lines WHERE journal_id='3daf7f70-dbf5-44c0-b158-bc96cdb7caf6' AND account_code='221001')<>109999.99
 OR (SELECT sum(debit) FROM tw_accounting_journal_lines WHERE journal_id='9ed88c7c-12c2-48e0-a7bd-29882fc38983')<>625000
 THEN RAISE EXCEPTION 'Unexpected repaired totals';END IF;
END $$;
COMMIT;
