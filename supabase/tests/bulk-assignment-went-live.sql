-- Development only. All changes and fixture publications roll back.
BEGIN;
DO $$
DECLARE l uuid;c uuid;p uuid;q uuid;d uuid;pub uuid;actor uuid;changed integer;before_money jsonb;after_money jsonb;
BEGIN
 SELECT s.campaign_line_id INTO STRICT l FROM assignment_post_schedule s GROUP BY s.campaign_line_id HAVING count(*)>=3 LIMIT 1;
 SELECT campaign_header_id INTO c FROM campaign_lines WHERE id=l;
 SELECT id,assignment_deliverable_id INTO p,d FROM assignment_post_schedule WHERE campaign_line_id=l ORDER BY sequence_number,id LIMIT 1;
 SELECT id INTO q FROM assignment_post_schedule WHERE campaign_line_id=l AND id<>p ORDER BY sequence_number,id LIMIT 1;
 SELECT jsonb_agg(to_jsonb(s)-ARRAY['live_date','status','metadata','updated_at'] ORDER BY id) INTO before_money FROM assignment_post_schedule s WHERE campaign_line_id=l;
 PERFORM set_config('app.assignment_live_sync','on',true);
 DELETE FROM campaign_publications cp WHERE publication_assignment_line(cp)=l;
 UPDATE campaign_lines SET metadata='{}' WHERE id=l;
 UPDATE assignment_post_schedule SET live_date=NULL,status='draft',metadata='{}' WHERE campaign_line_id=l;
 UPDATE assignment_deliverables SET live_date=NULL,metadata='{}' WHERE campaign_line_id=l;
 UPDATE assignment_post_schedule SET live_date='2026-08-01',metadata='{"live_date_source":"manual"}' WHERE id=p;
 INSERT INTO campaign_publications(campaign_header_id,campaign_line_id,assignment_deliverable_id,assignment_post_schedule_id,publication_date,status)
 VALUES(c,l,d,q,'2026-08-05 12:00:00+00','draft') RETURNING id INTO pub;
 UPDATE assignment_post_schedule SET live_date='2026-08-05',metadata=jsonb_build_object('live_date_source','publication','publication_id',pub) WHERE id=q;
 PERFORM set_config('app.assignment_live_sync','',true);
 BEGIN PERFORM bulk_record_assignment_went_live(c,ARRAY[l],'2026-08-10'); RAISE EXCEPTION 'Authorization bypass';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM='Authorization bypass' THEN RAISE; END IF; END;
 SELECT profiles.id INTO STRICT actor FROM profiles JOIN roles r ON r.id=profiles.role_id WHERE r.slug='super_admin' AND profiles.is_active LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2')::text,true);
 BEGIN PERFORM bulk_record_assignment_went_live(c,ARRAY[gen_random_uuid()],'2026-08-10'); RAISE EXCEPTION 'Scope bypass';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM='Scope bypass' THEN RAISE; END IF; END;
 BEGIN PERFORM bulk_record_assignment_went_live(c,ARRAY[l],current_date+10); RAISE EXCEPTION 'Future bypass';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM='Future bypass' THEN RAISE; END IF; END;
 changed:=bulk_record_assignment_went_live(c,ARRAY[l,l],'2026-08-10');
 IF changed<>1 THEN RAISE EXCEPTION 'Duplicate line not deduplicated'; END IF;
 IF (SELECT live_date FROM assignment_post_schedule WHERE id=p)<>'2026-08-01' THEN RAISE EXCEPTION 'Existing date overwritten'; END IF;
 IF (SELECT live_date FROM assignment_post_schedule WHERE id=q)<>'2026-08-05' THEN RAISE EXCEPTION 'Publication date overwritten'; END IF;
 IF EXISTS(SELECT 1 FROM assignment_post_schedule WHERE campaign_line_id=l AND id NOT IN(p,q) AND live_date IS DISTINCT FROM '2026-08-10'::date) THEN RAISE EXCEPTION 'Missing dates not filled'; END IF;
 IF bulk_record_assignment_went_live(c,ARRAY[l],'2026-08-11')<>0 THEN RAISE EXCEPTION 'Repeat changed fully live package'; END IF;
 UPDATE campaign_publications SET publication_date='2026-08-06 12:00:00+00' WHERE id=pub;
 IF (SELECT live_date FROM assignment_post_schedule WHERE id=q)<>'2026-08-06' THEN RAISE EXCEPTION 'Publication update failed'; END IF;
 IF (SELECT live_date FROM assignment_post_schedule WHERE id=p)<>'2026-08-01' THEN RAISE EXCEPTION 'Refresh overwrote preserved date'; END IF;
 IF EXISTS(SELECT 1 FROM assignment_post_schedule WHERE campaign_line_id=l AND id NOT IN(p,q) AND live_date IS DISTINCT FROM '2026-08-10'::date) THEN RAISE EXCEPTION 'Refresh overwrote bulk date'; END IF;
 SELECT jsonb_agg(to_jsonb(s)-ARRAY['live_date','status','metadata','updated_at'] ORDER BY id) INTO after_money FROM assignment_post_schedule s WHERE campaign_line_id=l;
 IF before_money IS DISTINCT FROM after_money THEN RAISE EXCEPTION 'Commercial fields changed'; END IF;
 PERFORM record_assignment_went_live(c,p,'2026-08-02');
 IF (SELECT live_date FROM assignment_post_schedule WHERE id=p)<>'2026-08-02' THEN RAISE EXCEPTION 'Individual correction was blocked by bulk date'; END IF;
 IF (SELECT live_date FROM assignment_post_schedule WHERE id=q)<>'2026-08-06' THEN RAISE EXCEPTION 'Individual correction overwrote publication date'; END IF;
 RAISE NOTICE 'PASS: authorization, scope, future date, deduplication, missing-only, existing and publication preservation, repeat, refresh, unchanged financials';
END $$;
ROLLBACK;

