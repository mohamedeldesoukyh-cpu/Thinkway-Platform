-- Development only. All data, source numbers and journal counters roll back.
BEGIN;
DO $$
DECLARE extra uuid:=gen_random_uuid();other_client uuid:=gen_random_uuid();other_invoice uuid:=gen_random_uuid();source jsonb;serial_before bigint; journal_count_before integer; prep_cancel uuid:=gen_random_uuid();bank_profile uuid:=gen_random_uuid();bank_statement uuid:=gen_random_uuid();before_count integer;bank_line integer;actor uuid; viewer uuid; customer uuid:=gen_random_uuid(); inv uuid:=gen_random_uuid(); egp uuid:=gen_random_uuid(); c uuid; j uuid; j2 uuid; original uuid; p uuid; rev uuid; req uuid:=gen_random_uuid(); q jsonb; blocked boolean; period uuid; vendor uuid; val jsonb; quote jsonb; rv uuid:=gen_random_uuid(); av uuid:=gen_random_uuid(); cost uuid:=gen_random_uuid(); pv uuid:=gen_random_uuid(); saved jsonb;
BEGIN
 SELECT p.id INTO actor FROM profiles p JOIN roles r ON r.id=p.role_id WHERE r.slug='super_admin' AND p.is_active LIMIT 1;
 SELECT p.id INTO viewer FROM profiles p JOIN roles r ON r.id=p.role_id WHERE r.slug='viewer' AND p.is_active AND NOT EXISTS(SELECT 1 FROM client_users WHERE profile_id=p.id) AND NOT EXISTS(SELECT 1 FROM influencers WHERE profile_id=p.id) LIMIT 1;
 IF actor IS NULL OR viewer IS NULL THEN RAISE EXCEPTION 'Development actors missing'; END IF;
 INSERT INTO clients(id,document_number,name,currency) VALUES(customer,'QA-RECEIPT-'||customer,'QA receipt rollback','EGP');
 INSERT INTO invoices(id,document_number,client_id,issue_date,currency,subtotal,tax_amount,total,revenue_before_vat,revenue_vat_amount,revenue_after_vat,amounts_finalized_at)
 VALUES(inv,'QA-INV-'||inv,customer,'2026-01-15','USD',100.05,14.01,114.06,100.05,14.01,114.06,now()),(egp,'QA-INV-'||egp,customer,'2026-01-15','EGP',100,0,100,100,0,100,now());
 INSERT INTO md_exchange_rates(from_currency,to_currency,exchange_rate,effective_start_date,effective_end_date,is_active,source)
 VALUES('USD','EGP',50.12345678,'2026-01-15','2026-01-15',true,'QA receipt rollback'),('USD','EGP',51,'2026-02-01','2026-02-01',true,'QA receipt rollback'),('USD','EGP',49,'2026-02-02','2026-02-02',true,'QA receipt rollback');
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2')::text,true);
 SET LOCAL ROLE authenticated;
 c:=tw_accounting_create_company('QA receipt rollback','EG','EGP','2026-01-01','[
 {"code":"100000","name":"Assets","parent":null,"type":"Asset","normal":"Debit","kind":"Group"},
 {"code":"131001","name":"Vendor advances","parent":"100000","type":"Asset","normal":"Debit","kind":"Control","subledger":"Supplier / creator"},
 {"code":"111001","name":"Cash and bank","parent":"100000","type":"Asset","normal":"Debit","kind":"Posting"},
 {"code":"121001","name":"Customers","parent":"100000","type":"Asset","normal":"Debit","kind":"Control","subledger":"Customer"},
 {"code":"200000","name":"Liabilities","parent":null,"type":"Liability","normal":"Credit","kind":"Group"},
 {"code":"211001","name":"Vendors","parent":"200000","type":"Liability","normal":"Credit","kind":"Control","subledger":"Supplier / creator"},
 {"code":"221001","name":"Customer advances","parent":"200000","type":"Liability","normal":"Credit","kind":"Control","subledger":"Customer"},
 {"code":"231001","name":"Output VAT","parent":"200000","type":"Liability","normal":"Credit","kind":"Posting"},
 {"code":"400000","name":"Revenue","parent":null,"type":"Revenue","normal":"Credit","kind":"Group"},
 {"code":"411001","name":"Campaign revenue","parent":"400000","type":"Revenue","normal":"Credit","kind":"Posting"},
 {"code":"712001","name":"Realized gain","parent":"400000","type":"Revenue","normal":"Credit","kind":"Posting"},
 {"code":"500000","name":"Expenses","parent":null,"type":"Expense","normal":"Debit","kind":"Group"},
 {"code":"722001","name":"Realized loss","parent":"500000","type":"Expense","normal":"Debit","kind":"Posting"}]');
 PERFORM tw_accounting_submit_invoice(inv,c);original:=tw_accounting_post_invoice(inv,c,1,'2026-01-15','121001','411001','231001',50.12345678);
 PERFORM tw_accounting_submit_invoice(egp,c);PERFORM tw_accounting_post_invoice(egp,c,1,'2026-01-15','121001','411001',NULL,1);
 -- Historical settlement fixture only: automatic posting now uses today's journal date.
 RESET ROLE;
 UPDATE tw_accounting_journals SET entry_date='2026-01-15' WHERE company_id=c AND source_invoice_id IN(inv,egp);
 SET LOCAL ROLE authenticated;
 UPDATE tw_accounting_companies SET currencies=ARRAY['EGP','USD'] WHERE id=c;
 SELECT id INTO vendor FROM influencers WHERE document_number IS NOT NULL LIMIT 1;
 IF vendor IS NULL THEN RAISE EXCEPTION 'Dev vendor directory unavailable'; END IF;

 RESET ROLE;
 INSERT INTO clients(id,document_number,name,currency) VALUES(other_client,'QA-OTHER-'||other_client,'QA other client','EGP');
 INSERT INTO invoices(id,document_number,client_id,issue_date,currency,subtotal,tax_amount,total,revenue_before_vat,revenue_vat_amount,revenue_after_vat,amounts_finalized_at)
 VALUES(extra,'QA-INV-'||extra,customer,current_date,'EGP',200,0,200,200,0,200,now()),(other_invoice,'QA-INV-'||other_invoice,other_client,current_date,'EGP',50,0,50,50,0,50,now());
 SET LOCAL ROLE authenticated;
 PERFORM tw_accounting_submit_invoice(extra,c);PERFORM tw_accounting_post_invoice(extra,c,1,current_date,'121001','411001',NULL,1);
 source:=tw_accounting_media_receipt_source(c,ARRAY[egp,extra,egp]);
 IF jsonb_array_length(source->'documents')<>2 OR (source->>'amount')::numeric<>300 OR jsonb_array_length(source->'allocations')<>2 THEN RAISE EXCEPTION 'Incorrect source dedupe or totals'; END IF;
 blocked:=false;BEGIN PERFORM tw_accounting_media_receipt_source(c,ARRAY[egp,inv]);EXCEPTION WHEN raise_exception THEN blocked:=true;END;IF NOT blocked THEN RAISE EXCEPTION 'Mixed currency accepted';END IF;
 blocked:=false;BEGIN PERFORM tw_accounting_media_receipt_source(c,ARRAY[egp,other_invoice]);EXCEPTION WHEN raise_exception THEN blocked:=true;END;IF NOT blocked THEN RAISE EXCEPTION 'Mixed client accepted';END IF;
 blocked:=false;BEGIN PERFORM tw_accounting_media_receipt_source(c,ARRAY[gen_random_uuid()]);EXCEPTION WHEN raise_exception THEN blocked:=true;END;IF NOT blocked THEN RAISE EXCEPTION 'Missing invoice accepted';END IF;
 val:=jsonb_build_object('company',c,'kind','receipt','party',customer,'currency','EGP','date',current_date,'amount',source->>'amount','cash','111001','control','121001','advance','221001','gain','712001','loss','722001','parent',NULL,'advanceRow',false,'method','bank_transfer','reference','QA one receipt two invoices','lines',source->'allocations');
 quote:=tw_accounting_settlement_quote(val);j:=tw_accounting_settlement_post(rv,val,quote);
 IF (quote->>'advance')::numeric<>0 OR (SELECT amount_paid FROM invoices WHERE id=egp)<>100 OR (SELECT amount_paid FROM invoices WHERE id=extra)<>200 THEN RAISE EXCEPTION 'Allocations did not mirror into Media';END IF;
 IF (SELECT count(*) FROM tw_accounting_settlements WHERE id=rv)<>1 OR (SELECT count(*) FROM tw_accounting_settlement_lines WHERE settlement_id=rv)<>2 THEN RAISE EXCEPTION 'Expected one receipt and two allocations';END IF;

 saved:=tw_accounting_statement_filtered(c,'2026-01-01',current_date,'121001','client',customer,'EGP',0,NULL,'{}');
 IF (SELECT count(*) FROM jsonb_array_elements(saved->'rows') r WHERE r->>'id'=j::text)<>1 THEN RAISE EXCEPTION 'Receipt appears as multiple statement movements';END IF;
 IF (SELECT (r->>'credit')::numeric FROM jsonb_array_elements(saved->'rows') r WHERE r->>'id'=j::text)<>300 THEN RAISE EXCEPTION 'Consolidated receipt total incorrect';END IF;
 IF NOT coalesce((SELECT (r->>'settled_invoice_numbers') LIKE '%'||egp::text||'%' AND (r->>'settled_invoice_numbers') LIKE '%'||extra::text||'%' FROM jsonb_array_elements(saved->'rows') r WHERE r->>'id'=j::text),false) THEN RAISE EXCEPTION 'Settled invoice references missing';END IF;
 SELECT count(*) INTO journal_count_before FROM tw_accounting_journals WHERE company_id=c;
 PERFORM tw_accounting_settlement_post(rv,val,quote);
 IF (SELECT count(*) FROM tw_accounting_journals WHERE company_id=c)<>journal_count_before THEN RAISE EXCEPTION 'Retry duplicated journal';END IF;
 blocked:=false;BEGIN PERFORM tw_accounting_media_receipt_source(c,ARRAY[egp,extra]);EXCEPTION WHEN raise_exception THEN blocked:=true;END;IF NOT blocked THEN RAISE EXCEPTION 'Settled invoices accepted';END IF;

 -- Correction preview rolls back all journals, balances and counters; post is atomic.
 BEGIN
  IF jsonb_array_length(tw_accounting_open_items(c,'client',customer,'EGP','121001'))<>0 THEN RAISE EXCEPTION 'Settled invoices leaked into new receipt';END IF;
  saved:=tw_accounting_receipt_edit_items(c,rv);
  IF jsonb_array_length(saved)<>2 OR (SELECT sum((x->>'outstanding')::numeric) FROM jsonb_array_elements(saved)x)<>300 THEN RAISE EXCEPTION 'Own settled allocations unavailable for edit';END IF;
  SELECT sum(last_number) INTO serial_before FROM tw_accounting_document_sequences WHERE company_id=c;
  SELECT count(*) INTO journal_count_before FROM tw_accounting_journals WHERE company_id=c;
  q:=tw_accounting_correct_receipt(c,rv,req,'quote',current_date,'QA reallocate',jsonb_build_array(jsonb_build_object('id',egp,'amount','50'),jsonb_build_object('id',extra,'amount','200')));
  IF (q->>'advance')::numeric<>50 OR (SELECT status FROM tw_accounting_settlements WHERE id=rv)<>'posted' OR (SELECT amount_paid FROM invoices WHERE id=egp)<>100 OR (SELECT count(*) FROM tw_accounting_journals WHERE company_id=c)<>journal_count_before OR (SELECT sum(last_number) FROM tw_accounting_document_sequences WHERE company_id=c)<>serial_before THEN RAISE EXCEPTION 'Preview changed saved balances or counters';END IF;
  blocked:=false;BEGIN PERFORM tw_accounting_correct_receipt(c,rv,req,'post',current_date,'QA stale',jsonb_build_array(jsonb_build_object('id',egp,'amount','50')),q);EXCEPTION WHEN serialization_failure THEN blocked:=true;END;
  IF NOT blocked OR (SELECT status FROM tw_accounting_settlements WHERE id=rv)<>'posted' THEN RAISE EXCEPTION 'Stale correction did not roll back';END IF;
  saved:=tw_accounting_correct_receipt(c,rv,req,'post',current_date,'QA reallocate',jsonb_build_array(jsonb_build_object('id',egp,'amount','50'),jsonb_build_object('id',extra,'amount','200')),q);
  IF (SELECT status FROM tw_accounting_settlements WHERE id=rv)<>'reversed' OR (SELECT amount_paid FROM invoices WHERE id=egp)<>50 OR (SELECT amount_paid FROM invoices WHERE id=extra)<>200 THEN RAISE EXCEPTION 'Correction did not update Media allocations';END IF;
  IF (SELECT sum(l.debit-l.credit) FROM tw_accounting_journal_lines l JOIN tw_accounting_journals j ON j.id=l.journal_id WHERE j.company_id=c AND l.account_code='111001')<>300 THEN RAISE EXCEPTION 'Correction duplicated bank movement';END IF;
  SELECT count(*) INTO before_count FROM tw_accounting_journals WHERE company_id=c;
  PERFORM tw_accounting_correct_receipt(c,rv,req,'post',current_date,'QA reallocate',jsonb_build_array(jsonb_build_object('id',egp,'amount','50'),jsonb_build_object('id',extra,'amount','200')),q);
  IF (SELECT count(*) FROM tw_accounting_journals WHERE company_id=c)<>before_count THEN RAISE EXCEPTION 'Correction retry duplicated receipt';END IF;
  IF jsonb_array_length(tw_accounting_open_items(c,'client',customer,'EGP','121001'))<>1 THEN RAISE EXCEPTION 'Unsettled list not refreshed after correction';END IF;
  RAISE NOTICE 'PASS: correction own invoices, preview rollback, stale-save rollback, Media sync, bank total, idempotency';
  RAISE EXCEPTION USING ERRCODE='PT002',MESSAGE='rollback correction fixture';
 EXCEPTION WHEN SQLSTATE 'PT002' THEN NULL;END;
 PERFORM tw_accounting_settlement_reverse(rv,c,current_date,'QA restore balances');
 saved:=tw_accounting_statement_filtered(c,'2026-01-01',current_date,'121001','client',customer,'EGP',0,NULL,'{}');
 IF (SELECT count(*) FROM jsonb_array_elements(saved->'rows') r WHERE r->>'transaction_type'='receipt')<>2 THEN RAISE EXCEPTION 'Receipt and reversal must remain separate movements';END IF;
 source:=tw_accounting_media_receipt_source(c,ARRAY[egp,extra]);
 IF (source->>'amount')::numeric<>300 THEN RAISE EXCEPTION 'Reversal failed to restore balances';END IF;
 val:=val||jsonb_build_object('amount','150','lines',jsonb_build_array(jsonb_build_object('id',egp,'amount','100'),jsonb_build_object('id',extra,'amount','50')));
 quote:=tw_accounting_settlement_quote(val);PERFORM tw_accounting_settlement_post(av,val,quote);
 IF (SELECT amount_paid FROM invoices WHERE id=extra)<>50 THEN RAISE EXCEPTION 'Partial allocation incorrect';END IF;
 source:=tw_accounting_media_receipt_source(c,ARRAY[extra]);IF (source->>'amount')::numeric<>150 THEN RAISE EXCEPTION 'Partial remaining amount incorrect';END IF;
 PERFORM set_config('request.jwt.claim.sub',viewer::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',viewer,'role','authenticated','aal','aal2')::text,true);
 blocked:=false;BEGIN PERFORM tw_accounting_receipt_edit_items(c,av);EXCEPTION WHEN insufficient_privilege THEN blocked:=true;END;IF NOT blocked THEN RAISE EXCEPTION 'Viewer accessed receipt editor';END IF;
 blocked:=false;BEGIN PERFORM tw_accounting_correct_receipt(c,av,gen_random_uuid(),'quote',current_date,'Unauthorized correction','[]');EXCEPTION WHEN insufficient_privilege THEN blocked:=true;END;IF NOT blocked THEN RAISE EXCEPTION 'Viewer previewed correction';END IF;
 blocked:=false;BEGIN PERFORM tw_accounting_media_receipt_source(c,ARRAY[extra]);EXCEPTION WHEN insufficient_privilege THEN blocked:=true;END;IF NOT blocked THEN RAISE EXCEPTION 'Viewer prepared receipt';END IF;
 RAISE NOTICE 'PASS: same-client/currency handoff, dedupe, full and partial allocations, one JV, idempotency, Media sync, stale invoices, reversal, access checks';
END $$;
ROLLBACK;
