-- Dev only: all fixture documents, accounts and serials roll back.
BEGIN;
-- Reproduce historical revenue-first invoices; this temporary definition rolls back.
CREATE OR REPLACE FUNCTION tw_accounting_invoice_mapping_preview(p_invoice uuid,p_company uuid,p_receivable text,p_revenue text,p_vat text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT tw_accounting_invoice_mapping_preview_before_mixed(p_invoice,p_company,p_receivable,p_revenue,p_vat);
$$;

DO $$
DECLARE sibling uuid:=gen_random_uuid();did uuid;req uuid:=gen_random_uuid();recognition uuid;original_lines jsonb;movement_lines jsonb;movement_count integer; historic_offset uuid:=gen_random_uuid();historic_snapshot jsonb;other_inv uuid:=gen_random_uuid();other_j uuid;source_j uuid;template jsonb;n integer;other_before jsonb;actor uuid;c uuid;client uuid;inv uuid:=gen_random_uuid();supplier uuid:=gen_random_uuid();cost uuid;note uuid;j uuid;j2 uuid;v integer;serial text;q jsonb;r jsonb;blocked boolean;k text;t text;l campaign_lines%ROWTYPE;a campaign_influencers%ROWTYPE; h campaign_headers%ROWTYPE; before_journals jsonb; before_lines jsonb; receipt_jv uuid; receipt_id uuid; receipt_before jsonb; receipt_jv_before jsonb;
BEGIN
 SELECT p.id INTO actor FROM profiles p JOIN roles ro ON ro.id=p.role_id WHERE ro.slug='super_admin' AND p.is_active LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2')::text,true);
 SET LOCAL ROLE authenticated;
 c:=tw_accounting_create_company('QA Media posting rollback','EG','EGP','2026-01-01','[{"code":"100000","name":"Assets","parent":null,"type":"Asset","normal":"Debit","kind":"Group"},{"code":"110000","name":"Cash and banks","parent":"100000","type":"Asset","normal":"Debit","kind":"Group"},{"code":"111001","name":"Petty Cash","parent":"110000","type":"Asset","normal":"Debit","kind":"Posting"},{"code":"112001","name":"Main Operating Bank","parent":"110000","type":"Asset","normal":"Debit","kind":"Posting"},{"code":"112002","name":"Foreign Currency Bank","parent":"110000","type":"Asset","normal":"Debit","kind":"Posting"},{"code":"113001","name":"Transfers in Transit","parent":"110000","type":"Asset","normal":"Debit","kind":"Posting"},{"code":"120000","name":"Receivables","parent":"100000","type":"Asset","normal":"Debit","kind":"Group"},{"code":"121001","name":"Trade Accounts Receivable","parent":"120000","type":"Asset","normal":"Debit","kind":"Control","subledger":"Customer"},{"code":"122001","name":"Unbilled Revenue / Contract Assets","parent":"120000","type":"Asset","normal":"Debit","kind":"Control","subledger":"Customer"},{"code":"123001","name":"Allowance for Credit Losses","parent":"120000","type":"Asset","normal":"Credit","kind":"Posting"},{"code":"130000","name":"Advances and prepayments","parent":"100000","type":"Asset","normal":"Debit","kind":"Group"},{"code":"131001","name":"Supplier and Creator Advances","parent":"130000","type":"Asset","normal":"Debit","kind":"Control","subledger":"Supplier / creator"},{"code":"132001","name":"Staff Advances","parent":"130000","type":"Asset","normal":"Debit","kind":"Control","subledger":"Employee"},{"code":"133001","name":"Prepaid Expenses","parent":"130000","type":"Asset","normal":"Debit","kind":"Posting"},{"code":"134001","name":"Refundable Deposits","parent":"130000","type":"Asset","normal":"Debit","kind":"Posting"},{"code":"140000","name":"Recoverable taxes","parent":"100000","type":"Asset","normal":"Debit","kind":"Group"},{"code":"141001","name":"Recoverable Input VAT","parent":"140000","type":"Asset","normal":"Debit","kind":"Control","subledger":"Supplier / creator"},{"code":"142001","name":"Customer Withholding Tax Receivable","parent":"140000","type":"Asset","normal":"Debit","kind":"Control","subledger":"Customer"},{"code":"150000","name":"Fixed assets","parent":"100000","type":"Asset","normal":"Debit","kind":"Group"},{"code":"151001","name":"Computers and Equipment","parent":"150000","type":"Asset","normal":"Debit","kind":"Posting"},{"code":"152001","name":"Furniture and Fixtures","parent":"150000","type":"Asset","normal":"Debit","kind":"Posting"},{"code":"153001","name":"Vehicles","parent":"150000","type":"Asset","normal":"Debit","kind":"Posting"},{"code":"154001","name":"Leasehold Improvements","parent":"150000","type":"Asset","normal":"Debit","kind":"Posting"},{"code":"159001","name":"Accumulated Depreciation — Computers","parent":"150000","type":"Asset","normal":"Credit","kind":"Posting"},{"code":"159002","name":"Accumulated Depreciation — Furniture","parent":"150000","type":"Asset","normal":"Credit","kind":"Posting"},{"code":"159003","name":"Accumulated Depreciation — Vehicles","parent":"150000","type":"Asset","normal":"Credit","kind":"Posting"},{"code":"159004","name":"Accumulated Depreciation — Leasehold Improvements","parent":"150000","type":"Asset","normal":"Credit","kind":"Posting"},{"code":"200000","name":"Liabilities","parent":null,"type":"Liability","normal":"Credit","kind":"Group"},{"code":"210000","name":"Payables","parent":"200000","type":"Liability","normal":"Credit","kind":"Group"},{"code":"211001","name":"Trade Accounts Payable","parent":"210000","type":"Liability","normal":"Credit","kind":"Control","subledger":"Supplier / creator"},{"code":"212001","name":"Accrued Campaign Costs","parent":"210000","type":"Liability","normal":"Credit","kind":"Posting"},{"code":"213001","name":"Accrued Operating Expenses","parent":"210000","type":"Liability","normal":"Credit","kind":"Posting"},{"code":"220000","name":"Customer advances","parent":"200000","type":"Liability","normal":"Credit","kind":"Group"},{"code":"221001","name":"Customer Advances / Deferred Revenue","parent":"220000","type":"Liability","normal":"Credit","kind":"Control","subledger":"Customer"},{"code":"230000","name":"Taxes payable","parent":"200000","type":"Liability","normal":"Credit","kind":"Group"},{"code":"231001","name":"Output VAT","parent":"230000","type":"Liability","normal":"Credit","kind":"Control","subledger":"Customer"},{"code":"232001","name":"Supplier Withholding Tax Payable","parent":"230000","type":"Liability","normal":"Credit","kind":"Control","subledger":"Supplier / creator"},{"code":"233001","name":"Payroll Tax Payable","parent":"230000","type":"Liability","normal":"Credit","kind":"Posting"},{"code":"234001","name":"Social Insurance Payable","parent":"230000","type":"Liability","normal":"Credit","kind":"Posting"},{"code":"235001","name":"Corporate Income Tax Payable","parent":"230000","type":"Liability","normal":"Credit","kind":"Posting"},{"code":"240000","name":"Other liabilities","parent":"200000","type":"Liability","normal":"Credit","kind":"Group"},{"code":"241001","name":"Salaries Payable","parent":"240000","type":"Liability","normal":"Credit","kind":"Posting"},{"code":"242001","name":"Employee Reimbursements Payable","parent":"240000","type":"Liability","normal":"Credit","kind":"Control","subledger":"Employee"},{"code":"243001","name":"Loans Payable","parent":"240000","type":"Liability","normal":"Credit","kind":"Posting"},{"code":"300000","name":"Equity","parent":null,"type":"Equity","normal":"Credit","kind":"Group"},{"code":"310000","name":"Capital","parent":"300000","type":"Equity","normal":"Credit","kind":"Group"},{"code":"311001","name":"Share Capital","parent":"310000","type":"Equity","normal":"Credit","kind":"Posting"},{"code":"312001","name":"Additional Capital Contributions","parent":"310000","type":"Equity","normal":"Credit","kind":"Posting"},{"code":"320000","name":"Reserves and earnings","parent":"300000","type":"Equity","normal":"Credit","kind":"Group"},{"code":"321001","name":"Retained Earnings","parent":"320000","type":"Equity","normal":"Credit","kind":"Posting"},{"code":"322001","name":"Current-Year Earnings","parent":"320000","type":"Equity","normal":"Credit","kind":"System"},{"code":"323001","name":"Approved Distributions","parent":"320000","type":"Equity","normal":"Debit","kind":"Posting"},{"code":"400000","name":"Revenue","parent":null,"type":"Revenue","normal":"Credit","kind":"Group"},{"code":"410000","name":"Service revenue","parent":"400000","type":"Revenue","normal":"Credit","kind":"Group"},{"code":"411001","name":"Influencer Campaign Revenue","parent":"410000","type":"Revenue","normal":"Credit","kind":"Posting"},{"code":"412001","name":"Media Buying Revenue","parent":"410000","type":"Revenue","normal":"Credit","kind":"Posting"},{"code":"413001","name":"Creative and Production Revenue","parent":"410000","type":"Revenue","normal":"Credit","kind":"Posting"},{"code":"414001","name":"Management and Retainer Fees","parent":"410000","type":"Revenue","normal":"Credit","kind":"Posting"},{"code":"415001","name":"Commission Revenue","parent":"410000","type":"Revenue","normal":"Credit","kind":"Posting"},{"code":"420000","name":"Revenue deductions","parent":"400000","type":"Revenue","normal":"Credit","kind":"Group"},{"code":"421001","name":"Sales Discounts and Allowances","parent":"420000","type":"Revenue","normal":"Debit","kind":"Posting"},{"code":"500000","name":"Direct costs","parent":null,"type":"Expense","normal":"Debit","kind":"Group"},{"code":"510000","name":"Campaign delivery","parent":"500000","type":"Expense","normal":"Debit","kind":"Group"},{"code":"511001","name":"Creator and Influencer Costs","parent":"510000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"512001","name":"Media Placement Costs","parent":"510000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"513001","name":"Production Costs","parent":"510000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"514001","name":"Campaign Freelancers","parent":"510000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"515001","name":"Campaign Travel and Logistics","parent":"510000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"600000","name":"Operating expenses","parent":null,"type":"Expense","normal":"Debit","kind":"Group"},{"code":"610000","name":"People costs","parent":"600000","type":"Expense","normal":"Debit","kind":"Group"},{"code":"611001","name":"Salaries","parent":"610000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"612001","name":"Bonuses and Incentives","parent":"610000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"613001","name":"Employer Social Insurance","parent":"610000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"614001","name":"Staff Benefits and Medical Insurance","parent":"610000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"620000","name":"Office and administration","parent":"600000","type":"Expense","normal":"Debit","kind":"Group"},{"code":"621001","name":"Rent","parent":"620000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"622001","name":"Utilities and Internet","parent":"620000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"623001","name":"Software and Subscriptions","parent":"620000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"624001","name":"Professional and Legal Fees","parent":"620000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"625001","name":"Office Supplies","parent":"620000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"626001","name":"Travel and Transportation","parent":"620000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"630000","name":"Other operating costs","parent":"600000","type":"Expense","normal":"Debit","kind":"Group"},{"code":"631001","name":"Marketing and Business Development","parent":"630000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"632001","name":"Bank Charges","parent":"630000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"633000","name":"Depreciation expenses","parent":"630000","type":"Expense","normal":"Debit","kind":"Group"},{"code":"633001","name":"Depreciation — Computers and Equipment","parent":"633000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"633002","name":"Depreciation — Furniture and Fixtures","parent":"633000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"633003","name":"Depreciation — Vehicles","parent":"633000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"633004","name":"Depreciation — Leasehold Improvements","parent":"633000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"634001","name":"Credit Loss Expense","parent":"630000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"700000","name":"Other income and expenses","parent":null,"type":"Expense","normal":"Debit","kind":"Group"},{"code":"710000","name":"Other income","parent":"700000","type":"Revenue","normal":"Credit","kind":"Group"},{"code":"711001","name":"Interest Income","parent":"710000","type":"Revenue","normal":"Credit","kind":"Posting"},{"code":"712001","name":"Realized Foreign Exchange Gains","parent":"710000","type":"Revenue","normal":"Credit","kind":"Posting"},{"code":"713001","name":"Unrealized Foreign Exchange Gains","parent":"710000","type":"Revenue","normal":"Credit","kind":"Posting"},{"code":"720000","name":"Other expenses","parent":"700000","type":"Expense","normal":"Debit","kind":"Group"},{"code":"721001","name":"Interest Expense","parent":"720000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"722001","name":"Realized Foreign Exchange Losses","parent":"720000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"723001","name":"Unrealized Foreign Exchange Losses","parent":"720000","type":"Expense","normal":"Debit","kind":"Posting"},{"code":"800000","name":"Income tax","parent":null,"type":"Expense","normal":"Debit","kind":"Group"},{"code":"810000","name":"Income tax expense","parent":"800000","type":"Expense","normal":"Debit","kind":"Group"},{"code":"811001","name":"Income Tax Expense","parent":"810000","type":"Expense","normal":"Debit","kind":"Posting"}]');
 RESET ROLE;
 SELECT * INTO STRICT l FROM campaign_lines WHERE NOT cost_locked AND vendor_io_id IS NULL AND EXISTS(SELECT 1 FROM campaign_influencers WHERE campaign_line_id=campaign_lines.id) LIMIT 1;
 SELECT * INTO STRICT a FROM campaign_influencers WHERE campaign_line_id=l.id LIMIT 1;
 l:=jsonb_populate_record(l,jsonb_build_object('id',gen_random_uuid(),'document_number','QA-ACCRUAL-'||inv,'name','Isolated accrual fixture','invoice_id',NULL,'vendor_io_id',NULL,'cost_locked',false,'revenue_locked',false,'vat_locked',false,'vendor_assignment_locked',false,'cost',600,'cost_before_vat',600,'cost_received',600,'cost_received_currency','EGP','usage_rights_cost',0,'currency_code','EGP','cost_vat_percent',0,'cost_vat_exempt',true,'fx_rate',1,'fx_cost_revenue_cross_rate',NULL,'pricing_mode','package','metadata','{}'::jsonb));
 SELECT * INTO h FROM campaign_headers WHERE id=l.campaign_header_id;
 h:=jsonb_populate_record(h,jsonb_build_object('id',gen_random_uuid(),'document_number','QA-CYCLE-'||inv,'name','Rollback campaign cycle'));
 INSERT INTO campaign_headers(id,document_number,name,client_id,brand_id,currency_code,status,created_by,start_date,end_date)
 VALUES(h.id,h.document_number,h.name,h.client_id,h.brand_id,h.currency_code,h.status,h.created_by,h.start_date,h.end_date);
 l.campaign_header_id:=h.id;
 INSERT INTO campaign_lines SELECT l.*;
 INSERT INTO campaign_lines SELECT (jsonb_populate_record(NULL::campaign_lines,to_jsonb(l)||jsonb_build_object('id',sibling,'document_number','QA-SIBLING-'||inv))).*;
 a:=jsonb_populate_record(a,jsonb_build_object('id',gen_random_uuid(),'campaign_line_id',l.id,'agreed_fee',600,'cost_before_vat',600,'cost_after_vat',600,'vendor_payment_status','unpaid'));
 a.campaign_header_id:=h.id; INSERT INTO campaign_influencers SELECT a.*;
 SET LOCAL ROLE authenticated;
 r:=tw_accounting_create_client(c,'QA queue client '||inv,'QA queue client '||inv,'direct','EGP','EG');client:=(r->>'id')::uuid;
 PERFORM tw_accounting_mapping_save(c,'assignment_cost','511001',NULL,0);
 PERFORM tw_accounting_mapping_save(c,'accrued_cost','212001',NULL,0);
 RESET ROLE;
 INSERT INTO invoices(id,document_number,client_id,issue_date,currency,subtotal,tax_amount,total,revenue_before_vat,revenue_vat_amount,revenue_after_vat) VALUES(inv,'QA-QUEUE-'||inv,client,'2026-01-15','EGP',1000,140,1140,1000,140,1140);
 INSERT INTO invoice_line_items(invoice_id,sort_order,description,quantity,unit_price,revenue_before_vat,revenue_vat_percent,campaign_line_id,metadata) VALUES(inv,1,'Accrual test',1,1000,1000,14,l.id,'{"accounting_components":{"assignment_revenue":1000,"usage_rights_revenue":0,"agency_fee":0},"operational_source_amount":1000}');
 UPDATE invoices SET amounts_finalized_at=now() WHERE id=inv;
 SET LOCAL ROLE authenticated;
 q:=tw_accounting_media_source(c,'client_invoice',inv);
 IF q->'accruals'<>'[]'::jsonb THEN RAISE EXCEPTION 'Accrual default is not off';END IF;

 q:=tw_accounting_media_source(c,'client_invoice',inv);
 j:=tw_accounting_media_post(c,'client_invoice',inv,q->>'token');
 IF tw_accounting_media_post(c,'client_invoice',inv,q->>'token')<>j THEN RAISE EXCEPTION 'Duplicate invoice JV';END IF;

 IF (SELECT sum(credit) FROM tw_accounting_journal_lines WHERE journal_id=j AND account_code='231001')<>140 THEN RAISE EXCEPTION 'VAT was accrued or lost';END IF;
 RESET ROLE;
 INSERT INTO creator_supplier_invoices(id,request_id,assignment_id,status,invoice_number,invoice_date,country_code,currency,supplier_name,subtotal,vat_amount,confirmed,recorded_by) VALUES(supplier,gen_random_uuid(),a.id,'received','QA-SUP-'||supplier,'2026-01-16','EG','EGP','Isolated cost',200,28,true,actor);
 SET LOCAL ROLE authenticated;
 q:=tw_accounting_media_source(c,'supplier_invoice',supplier);j2:=tw_accounting_media_post(c,'supplier_invoice',supplier,q->>'token');

 RESET ROLE;
 INSERT INTO invoices(id,document_number,client_id,issue_date,currency,subtotal,tax_amount,total,revenue_before_vat,revenue_vat_amount,revenue_after_vat) VALUES(other_inv,'QA-OTHER-'||other_inv,client,'2026-01-15','EGP',1000,140,1140,1000,140,1140);
 INSERT INTO invoice_line_items(invoice_id,sort_order,description,quantity,unit_price,revenue_before_vat,revenue_vat_percent,campaign_line_id,metadata) VALUES(other_inv,1,'Other invoice',1,1000,1000,14,l.id,'{"accounting_components":{"assignment_revenue":1000,"usage_rights_revenue":0,"agency_fee":0},"operational_source_amount":1000}');
 UPDATE invoices SET amounts_finalized_at=now() WHERE id=other_inv;
 SET LOCAL ROLE authenticated;
 q:=tw_accounting_media_source(c,'client_invoice',other_inv);other_j:=tw_accounting_media_post(c,'client_invoice',other_inv,q->>'token');

 IF NOT EXISTS(SELECT 1 FROM campaign_accounting_lock_documents(h.id,NULL) x WHERE x.source_id=supplier AND x.journal_id=j2 AND x.year_id IS NOT NULL) THEN RAISE EXCEPTION 'Missing supplier/JV lock references';END IF;
 blocked:=false;BEGIN PERFORM campaign_accounting_lock_documents(h.id,ARRAY[gen_random_uuid()]);EXCEPTION WHEN OTHERS THEN blocked:=true;END;
 IF NOT blocked THEN RAISE EXCEPTION 'Foreign assignment accepted by reference lookup';END IF;
 -- Historical sources: four equal revenue components per invoice, as in INV8/13.
 FOREACH source_j IN ARRAY ARRAY[j,other_j] LOOP
  q:=tw_accounting_media_source(c,'client_invoice',CASE WHEN source_j=j THEN inv ELSE other_inv END);
  PERFORM media_unpost_document(c,'client_invoice',CASE WHEN source_j=j THEN inv ELSE other_inv END,(q->>'version')::integer,'QA legacy fixture');
  RESET ROLE;
  UPDATE tw_accounting_journal_lines SET description=l.document_number||' / creator revenue',credit=250,foreign_credit=250 WHERE journal_id=source_j AND account_code='411001';
  SELECT to_jsonb(x) INTO template FROM tw_accounting_journal_lines x WHERE journal_id=source_j AND account_code='411001';
  FOR n IN 4..6 LOOP INSERT INTO tw_accounting_journal_lines SELECT (jsonb_populate_record(NULL::tw_accounting_journal_lines,template||jsonb_build_object('line_number',n))).*;END LOOP;
  UPDATE tw_accounting_journals SET status='posted' WHERE id=source_j;
  UPDATE tw_accounting_invoice_submissions SET status='posted' WHERE journal_id=source_j;
  SET LOCAL ROLE authenticated;
 END LOOP;
 SELECT jsonb_build_array(
  jsonb_build_object('assignment',l.id,'sources',(SELECT jsonb_agg(journal_id::text||':'||line_number ORDER BY journal_id,line_number) FROM tw_accounting_journal_lines WHERE journal_id IN(j,other_j) AND account_code='411001')),
  jsonb_build_object('assignment',l.id,'sources',(SELECT jsonb_agg(journal_id::text||':'||line_number) FROM tw_accounting_journal_lines WHERE journal_id=j2 AND account_code='511001'))
 ) INTO r;
 note:=tw_accounting_defer_campaign_lines(c,(now() AT TIME ZONE 'Africa/Cairo')::date,'QA cross-invoice shared prebilling',r);
 RESET ROLE;
 INSERT INTO tw_accounting_journals(id,company_id,entry_date,activation_date,reference,memo,created_by,automatic_source,transaction_currency,exchange_rate,exchange_rate_date)
 VALUES(historic_offset,c,current_date,current_date,'QA historical offset','Historical offset fixture',actor,'invoice_prebilling_correction','EGP',1,current_date);
 PERFORM tw_accounting_auto_line(historic_offset,1,'411001','Historical offset fixture',1,0,1,0,client,NULL,(SELECT document_number FROM clients WHERE id=client));
 PERFORM tw_accounting_auto_line(historic_offset,2,'411001','Historical offset fixture',0,1,0,1,client,NULL,(SELECT document_number FROM clients WHERE id=client));
 PERFORM tw_accounting_finish_receipt_journal(historic_offset);
 SELECT to_jsonb(d) INTO historic_snapshot FROM tw_accounting_live_deferrals d WHERE d.journal_id=note LIMIT 1;
 INSERT INTO tw_accounting_prebilling_corrections(deferral_id,company_id,invoice_id,original_journal_id,correction_journal_id,snapshot,reason,restored)
 VALUES(gen_random_uuid(),c,other_inv,note,historic_offset,historic_snapshot,'Earlier correction fixture',true);
 blocked:=false;
 BEGIN UPDATE tw_accounting_journals SET status='pending' WHERE id=historic_offset;EXCEPTION WHEN OTHERS THEN blocked:=true;END;
 IF NOT blocked THEN RAISE EXCEPTION 'Direct history unpost bypassed source workflow';END IF;
 SET LOCAL ROLE authenticated;

 SELECT jsonb_agg(to_jsonb(x) ORDER BY journal_id,line_number) INTO before_lines FROM tw_accounting_journal_lines x WHERE journal_id IN(note,j2,other_j);
 SELECT to_jsonb(x) INTO other_before FROM tw_accounting_journals x WHERE id=other_j;
 -- Locked-source failure rolls back the offset AND reconstructed remainder.
 BEGIN
  PERFORM tw_accounting_control_action(c,'lock',(SELECT jsonb_build_array(jsonb_build_object('id',id,'version',version)) FROM tw_accounting_journals WHERE id=j),'QA shared source lock');
  q:=tw_accounting_media_source(c,'client_invoice',inv);blocked:=false;
  BEGIN PERFORM media_unpost_document(c,'client_invoice',inv,(q->>'version')::integer,'QA rollback shared');EXCEPTION WHEN OTHERS THEN blocked:=true;END;
  IF NOT blocked OR EXISTS(SELECT 1 FROM tw_accounting_prebilling_corrections WHERE invoice_id=inv) OR (SELECT count(*) FROM tw_accounting_live_deferrals WHERE company_id=c)<>2 THEN RAISE EXCEPTION 'Failure changed shared tracking';END IF;
  RAISE EXCEPTION 'Rollback lock' USING ERRCODE='ZX001';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;END;
 q:=tw_accounting_media_source(c,'client_invoice',inv);v:=(q->>'version')::integer;
 PERFORM media_unpost_document(c,'client_invoice',inv,v,'QA first invoice only');
 IF (SELECT status FROM tw_accounting_journals WHERE id=historic_offset)<>'pending' THEN RAISE EXCEPTION 'Historical offset did not pause with original';END IF;
 IF (SELECT status FROM tw_accounting_journals WHERE id=j)<>'pending' THEN RAISE EXCEPTION 'First invoice not pending';END IF;
 IF other_before IS DISTINCT FROM (SELECT to_jsonb(x) FROM tw_accounting_journals x WHERE id=other_j) THEN RAISE EXCEPTION 'Other invoice changed';END IF;
 IF before_lines IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(x) ORDER BY journal_id,line_number) FROM tw_accounting_journal_lines x WHERE journal_id IN(note,j2,other_j)) THEN RAISE EXCEPTION 'Historical or unrelated lines changed';END IF;
 IF (SELECT sum(x.credit-x.debit) FROM tw_accounting_journal_lines x JOIN tw_accounting_journals z ON z.id=x.journal_id WHERE x.company_id=c AND z.status='posted' AND x.account_code='221001')<>0 THEN RAISE EXCEPTION 'Shared deferral should be pending during correction';END IF;
 IF (SELECT count(*) FROM tw_accounting_live_deferrals WHERE company_id=c)<>2 THEN RAISE EXCEPTION 'Expected one remaining revenue tracker and one prepaid cost';END IF;
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_pending_deferral_edits WHERE source_journal_id=j) THEN RAISE EXCEPTION 'Missing pending recognition tracker';END IF;
 PERFORM media_unpost_document(c,'client_invoice',inv,v,'QA retry');
 IF (SELECT count(*) FROM tw_accounting_pending_deferral_edits WHERE source_journal_id=j)<>1 THEN RAISE EXCEPTION 'Retry duplicated';END IF;
 UPDATE invoices SET regeneration_status='pending_regeneration',status='draft' WHERE id=inv;
 UPDATE invoices SET subtotal=1200,tax_amount=168,total=1368,revenue_before_vat=1200,revenue_vat_amount=168,revenue_after_vat=1368 WHERE id=inv;
 UPDATE invoice_line_items SET unit_price=1200,revenue_before_vat=1200,metadata='{"accounting_components":{"assignment_revenue":1200,"usage_rights_revenue":0,"agency_fee":0},"operational_source_amount":1200}' WHERE invoice_id=inv;
 UPDATE invoices SET regeneration_status='active',version_number=version_number+1,amounts_finalized_at=now() WHERE id=inv;
 q:=tw_accounting_media_source(c,'client_invoice',inv);PERFORM tw_accounting_media_post(c,'client_invoice',inv,q->>'token');
 IF (SELECT sum(x.credit-x.debit) FROM tw_accounting_journal_lines x JOIN tw_accounting_journals z ON z.id=x.journal_id WHERE x.company_id=c AND z.status='posted' AND x.account_code='221001')<>2200 THEN RAISE EXCEPTION 'Reposted combined balance incorrect';END IF;
 q:=tw_accounting_media_source(c,'client_invoice',other_inv);PERFORM media_unpost_document(c,'client_invoice',other_inv,(q->>'version')::integer,'QA second invoice only');
 IF (SELECT status FROM tw_accounting_journals WHERE id=j)<>'posted' THEN RAISE EXCEPTION 'Second unpost changed first invoice';END IF;
 IF (SELECT sum(x.credit-x.debit) FROM tw_accounting_journal_lines x JOIN tw_accounting_journals z ON z.id=x.journal_id WHERE x.company_id=c AND z.status='posted' AND x.account_code='221001')<>0 THEN RAISE EXCEPTION 'Shared recognition should be pending on second correction';END IF;
 q:=tw_accounting_media_source(c,'client_invoice',other_inv);PERFORM tw_accounting_media_post(c,'client_invoice',other_inv,q->>'token');
 IF (SELECT sum(x.credit-x.debit) FROM tw_accounting_journal_lines x JOIN tw_accounting_journals z ON z.id=x.journal_id WHERE x.company_id=c AND z.status='posted' AND x.account_code='221001')<>2200 THEN RAISE EXCEPTION 'Second repost incorrect';END IF;
 IF (SELECT status FROM tw_accounting_journals WHERE id=j2)<>'posted' THEN RAISE EXCEPTION 'Creator cost unposted';END IF;
 IF EXISTS(SELECT x.journal_id FROM tw_accounting_journal_lines x WHERE company_id=c GROUP BY x.journal_id HAVING sum(debit-credit)<>0) THEN RAISE EXCEPTION 'Unbalanced journals';END IF;

 -- Both source invoices may be pending; shared history resumes only after both.
 q:=tw_accounting_media_source(c,'client_invoice',inv);PERFORM media_unpost_document(c,'client_invoice',inv,(q->>'version')::integer,'QA bulk first');
 q:=tw_accounting_media_source(c,'client_invoice',other_inv);PERFORM media_unpost_document(c,'client_invoice',other_inv,(q->>'version')::integer,'QA bulk second');
 q:=tw_accounting_media_source(c,'client_invoice',inv);PERFORM tw_accounting_media_post(c,'client_invoice',inv,q->>'token');
 IF EXISTS(SELECT 1 FROM tw_accounting_journals WHERE id IN(note,historic_offset) AND status<>'pending') THEN RAISE EXCEPTION 'Shared JVs resumed before all sources';END IF;
 q:=tw_accounting_media_source(c,'client_invoice',other_inv);PERFORM tw_accounting_media_post(c,'client_invoice',other_inv,q->>'token');
 IF EXISTS(SELECT 1 FROM tw_accounting_journals WHERE id IN(j,other_j,note,historic_offset) AND status<>'posted') THEN RAISE EXCEPTION 'Shared history did not resume';END IF;
 IF EXISTS(SELECT 1 FROM tw_accounting_pending_deferral_edits WHERE source_journal_id IN(j,other_j)) THEN RAISE EXCEPTION 'Pending history remains';END IF;
 IF (SELECT sum(x.credit-x.debit) FROM tw_accounting_journal_lines x JOIN tw_accounting_journals z ON z.id=x.journal_id WHERE x.company_id=c AND z.status='posted' AND x.account_code='221001')<>2200 THEN RAISE EXCEPTION 'Bulk repost combined balance incorrect';END IF;

 RESET ROLE;
 SELECT d.id INTO did FROM tw_accounting_live_deferrals d JOIN tw_accounting_journal_lines pl ON pl.journal_id=d.journal_id AND pl.line_number=d.pnl_line_number WHERE d.company_id=c AND pl.account_code='411001';
 SELECT jsonb_agg(to_jsonb(pl) ORDER BY line_number) INTO original_lines FROM tw_accounting_journal_lines pl WHERE journal_id=note;
 IF (SELECT sum(credit) FROM tw_accounting_journal_lines WHERE journal_id=note AND account_code='221001')<>2200 THEN RAISE EXCEPTION 'Same prebilling JV was not revised';END IF;
 IF EXISTS(SELECT 1 FROM tw_accounting_deferral_movements WHERE deferral_id=did AND kind='basis_adjustment') THEN RAISE EXCEPTION 'Correction created a separate adjustment';END IF;
 UPDATE campaign_lines SET metadata=metadata||jsonb_build_object('went_live',true,'went_live_date',current_date::text) WHERE id=l.id;
 IF tw_accounting_assignment_achievement(sibling)<>0 THEN RAISE EXCEPTION 'Other assignment line was incorrectly achieved';END IF;
 IF (SELECT tw_accounting_assignment_achievement(l.id))<>1 THEN RAISE EXCEPTION 'Live line not fully achieved';END IF;
 IF EXISTS(SELECT 1 FROM tw_accounting_deferral_movements WHERE deferral_id=did AND kind='recognition') THEN RAISE EXCEPTION 'Revenue was released without selection';END IF;
 SET LOCAL ROLE authenticated;
 recognition:=tw_accounting_recognize_prebilling(c,did,700,current_date,req,2200,0,2200);
 IF tw_accounting_recognize_prebilling(c,did,700,current_date,req,2200,0,2200)<>recognition THEN RAISE EXCEPTION 'Retry duplicated recognition';END IF;
 blocked:=false;BEGIN PERFORM tw_accounting_recognize_prebilling(c,did,701,current_date,req,2200,0,2200);EXCEPTION WHEN OTHERS THEN blocked:=true;END;
 IF NOT blocked THEN RAISE EXCEPTION 'Mismatched request accepted';END IF;
 blocked:=false;BEGIN PERFORM tw_accounting_recognize_prebilling(c,did,1501,current_date,gen_random_uuid(),2200,700,2200);EXCEPTION WHEN OTHERS THEN blocked:=true;END;
 IF NOT blocked THEN RAISE EXCEPTION 'Over-recognition allowed';END IF;
 blocked:=false;BEGIN PERFORM tw_accounting_recognize_prebilling(c,did,100,current_date,gen_random_uuid(),2200,0,2200);EXCEPTION WHEN OTHERS THEN blocked:=true;END;
 IF NOT blocked THEN RAISE EXCEPTION 'Stale recognition accepted';END IF;
 SELECT jsonb_agg(to_jsonb(pl) ORDER BY line_number) INTO movement_lines FROM tw_accounting_journal_lines pl WHERE journal_id=recognition;
 q:=tw_accounting_media_source(c,'client_invoice',inv);PERFORM media_unpost_document(c,'client_invoice',inv,(q->>'version')::integer,'QA preserve partial recognition');
 IF (SELECT status FROM tw_accounting_journals WHERE id=recognition)<>'pending' THEN RAISE EXCEPTION 'Achievement not pending';END IF;
 q:=tw_accounting_media_source(c,'client_invoice',inv);PERFORM tw_accounting_media_post(c,'client_invoice',inv,q->>'token');
 IF original_lines IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(pl) ORDER BY line_number) FROM tw_accounting_journal_lines pl WHERE journal_id=note) THEN RAISE EXCEPTION 'Repost rewrote original';END IF;
 IF movement_lines IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(pl) ORDER BY line_number) FROM tw_accounting_journal_lines pl WHERE journal_id=recognition) THEN RAISE EXCEPTION 'Repost rewrote prior achievement';END IF;
 IF (SELECT sum(foreign_amount) FROM tw_accounting_deferral_movements WHERE deferral_id=did AND kind='recognition')<>2200 THEN RAISE EXCEPTION 'New achieved amount not posted on repost';END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(tw_accounting_prebilling_queue(c)) x WHERE x->>'id'=did::text AND (x->>'remaining')::numeric=0 AND x->>'pending'='false') THEN RAISE EXCEPTION 'Completed line missing from queue history';END IF;
 SELECT count(*) INTO movement_count FROM tw_accounting_deferral_movements WHERE deferral_id=did;
 q:=tw_accounting_media_source(c,'client_invoice',inv);PERFORM media_unpost_document(c,'client_invoice',inv,(q->>'version')::integer,'QA repeat without duplication');
 q:=tw_accounting_media_source(c,'client_invoice',inv);PERFORM tw_accounting_media_post(c,'client_invoice',inv,q->>'token');
 IF (SELECT count(*) FROM tw_accounting_deferral_movements WHERE deferral_id=did)<>movement_count THEN RAISE EXCEPTION 'Repeated cycle duplicated achievement';END IF;
 IF EXISTS(SELECT journal_id FROM tw_accounting_journal_lines WHERE company_id=c GROUP BY journal_id HAVING sum(debit-credit)<>0) THEN RAISE EXCEPTION 'Unbalanced new recognition';END IF;
 RAISE NOTICE 'PASS same-JV correction, selected partial achievement, idempotency, over-recognition and stale rejection, pending preservation, incremental repost and repeated cycle';
END $$;
ROLLBACK;
