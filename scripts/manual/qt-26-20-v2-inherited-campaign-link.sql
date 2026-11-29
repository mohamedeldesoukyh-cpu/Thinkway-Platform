-- Run only after backing up the target quotation. No financial rows are updated.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $repair$
DECLARE q quotations%ROWTYPE; old_row jsonb; after_row jsonb; tab text; fingerprint text; fingerprints jsonb := '{}'::jsonb;
BEGIN
 SELECT * INTO STRICT q FROM quotations WHERE id='891f51f5-d00d-457b-9bff-ec0eab8b4b55' AND serial_number='QT-2026-0020-V2' FOR UPDATE;
 IF q.campaign_header_id IS NULL THEN RAISE NOTICE 'Already independent; no update'; RETURN; END IF;
 IF q.status::text <> 'sent' OR q.parent_quotation_id IS DISTINCT FROM '22fdbf68-34a5-47d7-b323-34cab67138d7'::uuid OR q.campaign_header_id IS DISTINCT FROM '4ded3b81-94a8-4934-ad87-997770f61117'::uuid THEN RAISE EXCEPTION 'Quotation state changed; audit again'; END IF;
 IF NOT EXISTS(SELECT 1 FROM quotations p WHERE p.id=q.parent_quotation_id AND p.campaign_header_id=q.campaign_header_id) THEN RAISE EXCEPTION 'Not an inherited link'; END IF;
 IF EXISTS(SELECT 1 FROM campaign_headers c WHERE c.quotation_id=q.id OR c.accepted_quotation_id=q.id) OR EXISTS(SELECT 1 FROM campaign_lines l JOIN quotation_items i ON i.id=l.source_quotation_item_id WHERE i.quotation_id=q.id) THEN RAISE EXCEPTION 'Version has actual campaign provenance; do not unlink'; END IF;
 old_row := to_jsonb(q);
 FOREACH tab IN ARRAY ARRAY['campaign_headers','campaign_lines','invoices','payments','tw_accounting_journals','tw_accounting_journal_lines','campaign_client_journeys','campaign_client_reviews'] LOOP
   EXECUTE format('SELECT md5(coalesce(string_agg(to_jsonb(r)::text, E''\n'' ORDER BY to_jsonb(r)::text),'''')) FROM %I r',tab) INTO fingerprint;
   fingerprints := fingerprints || jsonb_build_object(tab,fingerprint);
 END LOOP;
 UPDATE quotations SET campaign_header_id=NULL WHERE id=q.id;
 SELECT to_jsonb(r) INTO after_row FROM quotations r WHERE id=q.id;
 IF (old_row - 'campaign_header_id' - 'updated_at') IS DISTINCT FROM (after_row - 'campaign_header_id' - 'updated_at') THEN RAISE EXCEPTION 'Unexpected quotation changes'; END IF;
 FOREACH tab IN ARRAY ARRAY['campaign_headers','campaign_lines','invoices','payments','tw_accounting_journals','tw_accounting_journal_lines','campaign_client_journeys','campaign_client_reviews'] LOOP
   EXECUTE format('SELECT md5(coalesce(string_agg(to_jsonb(r)::text, E''\n'' ORDER BY to_jsonb(r)::text),'''')) FROM %I r',tab) INTO fingerprint;
   IF fingerprint IS DISTINCT FROM fingerprints->>tab THEN RAISE EXCEPTION 'Protected table % changed; rollback',tab; END IF;
 END LOOP;
 RAISE NOTICE 'Removed only inherited campaign link; financial and client-workspace records unchanged';
END $repair$;
COMMIT;
