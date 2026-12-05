\set ON_ERROR_STOP on
-- Development fixtures are rolled back; no document numbers are allocated.
BEGIN;
DO $$ DECLARE actor uuid; company uuid; result jsonb; page integer:=0; ids text[]:=ARRAY[]::text[]; groups text[]:=ARRAY[]::text[]; current_groups text[]; total integer; row jsonb; BEGIN
 SELECT p.id INTO actor FROM profiles p JOIN roles r ON r.id=p.role_id WHERE r.slug='super_admin' AND p.is_active LIMIT 1;
 SELECT id INTO company FROM tw_accounting_companies ORDER BY id LIMIT 1;
 IF actor IS NULL OR company IS NULL THEN RAISE EXCEPTION 'Existing dev cost fixtures required'; END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 INSERT INTO tw_accounting_cost_invoices(id,company_id,vendor_id,vendor_code,vendor_name,document_date,currency,net,expense_account,payable_account,description,supporting_reference,created_by,assignment_line_id)
 SELECT gen_random_uuid(),company,v.id,'QA','QA grouped costs','2026-12-05','EGP',100,'511001','211001','QA rollback only','QA rollback only',actor,l.id
 FROM (SELECT DISTINCT ON(campaign_header_id) id FROM campaign_lines ORDER BY campaign_header_id,id LIMIT 12) l
 CROSS JOIN (SELECT id FROM influencers LIMIT 1) v CROSS JOIN generate_series(1,2);
 INSERT INTO tw_accounting_cost_invoices(id,company_id,vendor_id,vendor_code,vendor_name,document_date,currency,net,expense_account,payable_account,description,supporting_reference,created_by)
 SELECT gen_random_uuid(),company,id,'QA','QA unlinked','2026-12-05','USD',50,'511001','211001','QA rollback only','QA rollback only',actor FROM influencers LIMIT 1;
 SELECT count(*) INTO total FROM tw_accounting_cost_invoices WHERE company_id=company;
 LOOP
  result:=tw_accounting_filtered_cost_invoices(company,NULL,NULL,'',page);
  IF (result->>'count')::integer<>total THEN RAISE EXCEPTION 'Cost count changed'; END IF;
  SELECT array_agg(DISTINCT coalesce(x->>'campaign_id','unlinked')) INTO current_groups FROM jsonb_array_elements(result->'rows') x;
  IF groups && current_groups THEN RAISE EXCEPTION 'Campaign split across pages'; END IF;
  groups:=groups||coalesce(current_groups,ARRAY[]::text[]);
  FOR row IN SELECT * FROM jsonb_array_elements(result->'rows') LOOP
   IF row->>'id'=ANY(ids) THEN RAISE EXCEPTION 'Duplicate invoice'; END IF;
   ids:=array_append(ids,row->>'id');
   IF row->>'campaign_label' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(tw_accounting_filtered_cost_invoices(company,NULL,NULL,row->>'campaign_label',0)->'rows') x WHERE x->>'id'=row->>'id') THEN RAISE EXCEPTION 'Campaign number search missed invoice'; END IF;
  END LOOP;
  EXIT WHEN (page+1)*10>=(result->>'groupCount')::integer;page:=page+1;
 END LOOP;
 IF cardinality(ids)<>total THEN RAISE EXCEPTION 'Missing invoices'; END IF;
 IF jsonb_array_length(tw_accounting_filtered_cost_invoices(company,NULL,NULL,'no-such-cost-test',0)->'rows')<>0 THEN RAISE EXCEPTION 'No-match search failed'; END IF;
 IF (tw_accounting_filtered_cost_invoices(company,'1900-01-01','1900-01-02','',0)->>'count')::integer<>0 THEN RAISE EXCEPTION 'Date filter ignored'; END IF;
 result:=tw_accounting_filtered_cost_invoices(company,NULL,NULL,'QA',0,'draft');
 IF (result->>'count')::integer<>25 THEN RAISE EXCEPTION 'Draft filter missed fixtures'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(result->'rows') x WHERE x->>'status'<>'draft') THEN RAISE EXCEPTION 'Wrong status included'; END IF;
 IF (tw_accounting_filtered_cost_invoices(company,NULL,NULL,'QA',0,'internal')->>'count')::integer<>0 THEN RAISE EXCEPTION 'Status filter ignored'; END IF;
 FOR row IN SELECT * FROM jsonb_array_elements(result->'rows') LOOP
 IF row->>'client_id' IS NOT NULL AND (row->>'client_code') IS DISTINCT FROM (SELECT document_number FROM clients WHERE id=(row->>'client_id')::uuid) THEN RAISE EXCEPTION 'Wrong client code'; END IF;
 END LOOP;
 BEGIN PERFORM tw_accounting_filtered_cost_invoices(company,NULL,NULL,'',0,'invalid');RAISE EXCEPTION 'Bad filter accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Invalid cost filters' THEN RAISE;END IF; END;
 PERFORM set_config('request.jwt.claim.sub','',true);PERFORM set_config('request.jwt.claims','{}',true);
 BEGIN PERFORM tw_accounting_filtered_cost_invoices(company);RAISE EXCEPTION 'Anonymous access accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: % invoices preserved; campaign pagination, displayed-number search, dates, no matches and access denial',total;
END $$;
ROLLBACK;
