-- Development only. All fixtures and profile changes roll back.
BEGIN;
DO $$
DECLARE actor uuid; vendor uuid; customer uuid; c uuid; cost uuid:=gen_random_uuid(); j uuid; long_j uuid:=gen_random_uuid(); val jsonb; q jsonb; chart jsonb; lines jsonb; before_report jsonb; after_report jsonb; receipt_name text;
BEGIN
 IF EXISTS(SELECT 1 FROM tw_accounting_companies WHERE name='QA transaction party names') THEN RAISE EXCEPTION 'Fixture already exists';END IF;
 SELECT p.id INTO STRICT actor FROM profiles p JOIN roles r ON r.id=p.role_id WHERE r.slug='super_admin' AND p.is_active LIMIT 1;
 SELECT id INTO STRICT vendor FROM influencers WHERE has_commercial_profile AND coalesce(nullif(legal_name,''),nullif(display_name,'')) IS NOT NULL AND document_number IS NOT NULL LIMIT 1;
 SELECT id INTO STRICT customer FROM clients WHERE document_number IS NOT NULL LIMIT 1;
 SELECT jsonb_agg(jsonb_build_object('code',code,'name',name,'parent',parent_code,'type',account_type,'normal',normal_balance,'kind',kind,'subledger',subledger)) INTO chart FROM tw_accounting_accounts WHERE company_id='17ca6de9-9e0b-4879-aabb-23e8ed1d99d0' AND client_id IS NULL AND vendor_id IS NULL;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2')::text,true);
 SET LOCAL ROLE authenticated;
 c:=tw_accounting_create_company('QA transaction party names','EG','EGP','2026-01-01',chart);
 val:=jsonb_build_object('id',cost,'company',c,'version',NULL,'vendor',vendor,'date','2026-07-26','due','2026-08-26','currency','EGP','net','20000','tax','0','expense','511001','payable','211001','vat','','description','QA transaction names internal creator cost','reference','QA transaction names / TW-2026-0004-E','supplierNumber','','supplierDate','');
 PERFORM tw_accounting_cost_save(val);q:=tw_accounting_cost_fx(cost,c);j:=tw_accounting_cost_post(cost,c,1,(q->>'rate')::numeric);
 val:=jsonb_build_object('company',c,'kind','receipt','party',customer,'currency','EGP','date','2026-07-26','amount','1000','cash','111001','control','121001','advance','221001','gain','712001','loss','722001','parent',NULL,'advanceRow',true,'method','bank_transfer','reference','QA transaction names receipt','lines','[]'::jsonb);
 q:=tw_accounting_settlement_quote(val);PERFORM tw_accounting_settlement_post(gen_random_uuid(),val,q);
 val:=jsonb_build_object('company',c,'kind','payment','party',vendor,'currency','EGP','date','2026-07-26','amount','1000','cash','111001','control','211001','advance','131001','gain','712001','loss','722001','parent',NULL,'advanceRow',false,'method','bank_transfer','reference','QA transaction names payment','lines',jsonb_build_array(jsonb_build_object('id',cost,'amount','1000')));
 q:=tw_accounting_settlement_quote(val);PERFORM tw_accounting_settlement_post(gen_random_uuid(),val,q);
 SELECT jsonb_agg(jsonb_build_object('account','111001','description','QA transaction names multi-page line '||n,'debit',CASE WHEN n%2=1 THEN '100' ELSE '0' END,'credit',CASE WHEN n%2=0 THEN '100' ELSE '0' END)) INTO lines FROM generate_series(1,24)n;
 PERFORM tw_accounting_save_journal(long_j,c,'2026-07-26','QA transaction names multi-page','QA transaction names pagination verification',NULL,lines);

 UPDATE influencers SET metadata=coalesce(metadata,'{}')||'{"has_management_agency":false}'::jsonb,legal_name='',display_name='Coach Example (@coach_example) • Instagram photos and videos' WHERE id=vendor;
 SELECT party_name INTO receipt_name FROM tw_accounting_voucher_register WHERE company_id=c AND kind='receipt';
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_voucher_register WHERE company_id=c AND kind='payment' AND party_name='Coach Example') THEN RAISE EXCEPTION 'Direct payment name failed';END IF;
 before_report:=tw_accounting_statement_filtered(c,'2026-01-01','2026-12-31',NULL,'vendor',vendor,NULL,0,NULL,'{}');
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(before_report->'rows') r WHERE r->>'auxiliary' LIKE '%Coach Example%') THEN RAISE EXCEPTION 'Direct statement name failed';END IF;
 UPDATE influencers SET metadata=metadata||'{"has_management_agency":true,"agency_name":"QA Agency Legal Name"}'::jsonb WHERE id=vendor;
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_voucher_register WHERE company_id=c AND kind='payment' AND party_name='QA Agency Legal Name') THEN RAISE EXCEPTION 'Agency payment name failed';END IF;
 IF (SELECT party_name FROM tw_accounting_voucher_register WHERE company_id=c AND kind='receipt') IS DISTINCT FROM receipt_name THEN RAISE EXCEPTION 'Client receipt changed';END IF;
 after_report:=tw_accounting_statement_filtered(c,'2026-01-01','2026-12-31',NULL,'vendor',vendor,NULL,0,NULL,'{}');
 IF before_report->'accounts' IS DISTINCT FROM after_report->'accounts' OR before_report->'aging' IS DISTINCT FROM after_report->'aging' OR before_report->'count' IS DISTINCT FROM after_report->'count' THEN RAISE EXCEPTION 'Statement financial values changed';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(after_report->'rows') r WHERE r->>'auxiliary' NOT LIKE '%QA Agency Legal Name%' OR r->>'creator'<>'QA Agency Legal Name') THEN RAISE EXCEPTION 'Agency statement row names failed';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(after_report->'auxiliaries') r WHERE r->>'name' NOT LIKE '%QA Agency Legal Name%') THEN RAISE EXCEPTION 'Agency statement heading failed';END IF;
 IF (tw_accounting_party_lookup(c,'vendor','',vendor)->0->>'name')<>'QA Agency Legal Name' THEN RAISE EXCEPTION 'Agency party lookup failed';END IF;
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_settlements WHERE company_id=c AND vendor_id=vendor AND party_name<>'QA Agency Legal Name') THEN RAISE EXCEPTION 'Stored snapshot unexpectedly changed';END IF;
 RAISE NOTICE 'PASS direct/agency payment names, client receipt, statement rows/headings, party lookup and unchanged amounts/snapshots';

END $$;
ROLLBACK;
