\set ON_ERROR_STOP on
BEGIN;
DO $$ DECLARE actor uuid; company uuid; vendor uuid; cid uuid:=gen_random_uuid(); before_row jsonb; after_row jsonb; result jsonb; BEGIN
 SELECT p.id INTO actor FROM profiles p JOIN roles r ON r.id=p.role_id WHERE r.slug='super_admin' AND p.is_active LIMIT 1;
 SELECT id INTO company FROM tw_accounting_companies ORDER BY id LIMIT 1;
 SELECT id INTO vendor FROM influencers LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'aal','aal2')::text,true);
 INSERT INTO tw_accounting_cost_invoices(id,company_id,vendor_id,vendor_code,vendor_name,document_date,currency,net,expense_account,payable_account,description,supporting_reference,created_by,status)
 VALUES(cid,company,vendor,'QA','QA expectation rollback','2026-12-05','EGP',40000,'511001','211001','Rollback fixture','No serial allocated',actor,'internal');
 SELECT to_jsonb(c) INTO before_row FROM tw_accounting_cost_invoices c WHERE id=cid;
 after_row:=tw_accounting_cost_invoice_expectation(company,cid,1,true,'Supplier confirmed no invoice');
 IF NOT (after_row->>'supplier_invoice_not_expected')::boolean OR after_row->>'supplier_invoice_expectation_by'<>actor::text THEN RAISE EXCEPTION 'Decision not recorded';END IF;
 IF (before_row-ARRAY['version','supplier_invoice_not_expected','supplier_invoice_expectation_reason','supplier_invoice_expectation_by','supplier_invoice_expectation_at']) IS DISTINCT FROM (after_row-ARRAY['version','supplier_invoice_not_expected','supplier_invoice_expectation_reason','supplier_invoice_expectation_by','supplier_invoice_expectation_at']) THEN RAISE EXCEPTION 'Financial or other fields changed';END IF;
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_audit WHERE table_name='tw_accounting_cost_invoices' AND after_data->>'id'=cid::text AND (after_data->>'supplier_invoice_not_expected')::boolean) THEN RAISE EXCEPTION 'Audit missing';END IF;
 result:=tw_accounting_filtered_cost_invoices(company,NULL,NULL,'QA expectation rollback',0,'no_invoice');
 IF (result->>'count')::integer<>1 THEN RAISE EXCEPTION 'Not expected filter missed decision';END IF;
 IF (tw_accounting_filtered_cost_invoices(company,NULL,NULL,'QA expectation rollback',0,'internal')->>'count')::integer<>0 THEN RAISE EXCEPTION 'Still in pending filter';END IF;
 BEGIN PERFORM tw_accounting_cost_invoice_expectation(company,cid,1,false,'Invoice now expected');RAISE EXCEPTION 'Stale version accepted';EXCEPTION WHEN serialization_failure THEN NULL;END;
 BEGIN PERFORM tw_accounting_cost_invoice_expectation(gen_random_uuid(),cid,2,false,'Wrong company');RAISE EXCEPTION 'Wrong company accepted';EXCEPTION WHEN serialization_failure THEN NULL;END;
 BEGIN PERFORM tw_accounting_cost_invoice_expectation(company,cid,2,false,' ');RAISE EXCEPTION 'Empty reason accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Enter a reason between 3 and 500 characters' THEN RAISE;END IF;END;
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'aal','aal1')::text,true);
 BEGIN PERFORM tw_accounting_cost_invoice_expectation(company,cid,2,false,'Without MFA');RAISE EXCEPTION 'MFA bypass';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'aal','aal2')::text,true);
 after_row:=tw_accounting_cost_invoice_expectation(company,cid,2,false,'Supplier agreed to issue invoice');
 IF (after_row->>'supplier_invoice_not_expected')::boolean OR (after_row->>'version')::integer<>3 THEN RAISE EXCEPTION 'Could not reopen follow-up';END IF;
 UPDATE tw_accounting_cost_invoices SET status='supplier',supplier_number='QA-rollback-only' WHERE id=cid;
 BEGIN PERFORM tw_accounting_cost_invoice_expectation(company,cid,3,true,'Invoice already received');RAISE EXCEPTION 'Supplier status accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Only internal costs without a supplier invoice can be updated' THEN RAISE;END IF;END;
 RAISE NOTICE 'PASS: close/reopen, unchanged financial fields, audit, filters, concurrency, company scope, reason, MFA and received-invoice guards';
END $$;
ROLLBACK;
