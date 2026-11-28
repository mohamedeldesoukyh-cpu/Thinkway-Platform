-- Development only: every fixture edit is rolled back.
BEGIN;
DO $$
DECLARE l uuid; c uuid; d uuid; actor uuid; expected integer; snapshot jsonb; after_snapshot jsonb; outside_snapshot jsonb;
BEGIN
 SELECT campaign_line_id INTO STRICT l FROM assignment_deliverables GROUP BY campaign_line_id HAVING count(*)>=2 LIMIT 1;
 SELECT campaign_header_id INTO c FROM campaign_lines WHERE id=l;
 SELECT id INTO d FROM assignment_deliverables WHERE campaign_line_id=l ORDER BY id LIMIT 1;
 UPDATE assignment_deliverables SET metadata=coalesce(metadata,'{}'::jsonb)-'planned_posting_date' WHERE campaign_line_id=l;
 UPDATE assignment_deliverables SET metadata=metadata||'{"planned_posting_date":"2026-08-01","test_preserved":true}' WHERE id=d;
 SELECT count(*) INTO expected FROM assignment_deliverables WHERE campaign_line_id=l AND id<>d;
 SELECT jsonb_agg(to_jsonb(x)-'updated_at'-'metadata'||jsonb_build_object('metadata',x.metadata-'planned_posting_date') ORDER BY id) INTO snapshot FROM assignment_deliverables x WHERE campaign_line_id=l;
 SELECT jsonb_agg(to_jsonb(x) ORDER BY id) INTO outside_snapshot FROM assignment_deliverables x WHERE campaign_line_id<>l;
 BEGIN PERFORM bulk_set_assignment_planned_date(c,ARRAY[l],current_date+10); RAISE EXCEPTION 'Authorization bypass';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM='Authorization bypass' THEN RAISE; END IF; END;
 SELECT profiles.id INTO STRICT actor FROM profiles JOIN roles r ON r.id=profiles.role_id WHERE r.slug='super_admin' AND profiles.is_active LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2')::text,true);
 BEGIN PERFORM bulk_set_assignment_planned_date(c,ARRAY[l,gen_random_uuid()],current_date+10); RAISE EXCEPTION 'Scope bypass';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM='Scope bypass' THEN RAISE; END IF; END;
 IF bulk_set_assignment_planned_date(c,ARRAY[l,l],current_date+10)<>expected THEN RAISE EXCEPTION 'Incorrect update count'; END IF;
 IF (SELECT metadata->>'planned_posting_date' FROM assignment_deliverables WHERE id=d)<>'2026-08-01' THEN RAISE EXCEPTION 'Existing date changed'; END IF;
 IF EXISTS(SELECT 1 FROM assignment_deliverables WHERE campaign_line_id=l AND id<>d AND (metadata->>'planned_posting_date')::date IS DISTINCT FROM current_date+10) THEN RAISE EXCEPTION 'Empty date not filled'; END IF;
 IF bulk_set_assignment_planned_date(c,ARRAY[l],current_date+20)<>0 THEN RAISE EXCEPTION 'Repeat changed dates'; END IF;
 SELECT jsonb_agg(to_jsonb(x)-'updated_at'-'metadata'||jsonb_build_object('metadata',x.metadata-'planned_posting_date') ORDER BY id) INTO after_snapshot FROM assignment_deliverables x WHERE campaign_line_id=l;
 IF snapshot IS DISTINCT FROM after_snapshot THEN RAISE EXCEPTION 'Non-planning fields changed'; END IF;
 IF outside_snapshot IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(x) ORDER BY id) FROM assignment_deliverables x WHERE campaign_line_id<>l) THEN RAISE EXCEPTION 'Unselected assignment changed'; END IF;
 RAISE NOTICE 'PASS: authorization, scope, future planning, duplicate IDs, empty-only updates, preservation, idempotence, unselected assignments';
END $$;
ROLLBACK;
