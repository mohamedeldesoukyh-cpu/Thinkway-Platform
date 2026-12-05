-- Development only. Run after test-tw-accounting-allocations setup in the same
-- transaction (the runner combines them). Every fixture and serial rolls back.
RESET ROLE;
DO $$
DECLARE actor uuid; company uuid; a campaign_influencers%ROWTYPE; cost uuid:=gen_random_uuid(); voucher uuid:=gen_random_uuid(); refund uuid:=gen_random_uuid(); advance uuid:=gen_random_uuid(); applied uuid:=gen_random_uuid(); owner_payment uuid:=gen_random_uuid(); j uuid; value jsonb; quote jsonb; source jsonb; blocked boolean; before_paid numeric;
BEGIN
 SELECT p.id INTO actor FROM profiles p JOIN roles r ON r.id=p.role_id WHERE r.slug='super_admin' AND p.is_active LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2')::text,true);
 SELECT id INTO company FROM tw_accounting_companies WHERE name='QA receipt rollback' ORDER BY created_at DESC LIMIT 1;
 SELECT x.* INTO a FROM campaign_influencers x WHERE trim(x.currency)='EGP' AND EXISTS(SELECT 1 FROM vendor_ios v WHERE v.assignment_id=x.id AND v.influencer_id=x.influencer_id) AND NOT EXISTS(SELECT 1 FROM creator_payment_cost_holds h WHERE h.assignment_id=x.id) ORDER BY x.id LIMIT 1;
 IF a.id IS NULL THEN RAISE EXCEPTION 'Development assignment fixture missing'; END IF;
 SELECT coalesce(sum(original_amount),0) INTO before_paid FROM creator_payment_entries WHERE assignment_id=a.id AND status='paid' AND cleared_at IS NULL;
 SET LOCAL ROLE authenticated;
 value:=jsonb_build_object('id',cost,'company',company,'version',NULL,'vendor',a.influencer_id,'date',current_date::text,'due','','currency','EGP','net','100','tax','0','expense','722001','payable','211001','vat','111001','description','QA Media bridge cost','reference','QA source assignment','supplierNumber','','supplierDate','');
 PERFORM tw_accounting_cost_save(value);j:=tw_accounting_cost_post(cost,company,1,1);
 RESET ROLE;UPDATE tw_accounting_cost_invoices SET assignment_line_id=a.campaign_line_id WHERE id=cost;SET LOCAL ROLE authenticated;
 source:=tw_accounting_media_source(company,'payment',a.id,NULL,NULL);
 IF source->>'party'<>a.influencer_id::text OR NOT source->'documents' ? cost::text THEN RAISE EXCEPTION 'Payment handoff lost source/party'; END IF;
 value:=jsonb_build_object('company',company,'kind','payment','party',a.influencer_id,'mediaAssignment',a.id,'currency','EGP','date',current_date::text,'amount','40','cash','111001','control','211001','advance','131001','gain','712001','loss','722001','parent',NULL,'advanceRow',false,'method','bank_transfer','reference','QA Media bridge','lines',jsonb_build_array(jsonb_build_object('id',cost,'amount','40')));
 quote:=tw_accounting_settlement_quote(value);j:=tw_accounting_settlement_post(voucher,value,quote);
 SET CONSTRAINTS accounting_creator_payment_mirror IMMEDIATE;
 RESET ROLE;
 IF NOT EXISTS(SELECT 1 FROM creator_payment_entries e WHERE accounting_settlement_id=voucher AND assignment_id=a.id AND original_amount=40 AND e.source='accounting' AND status='paid') THEN RAISE EXCEPTION 'Payment did not reach Media: assignment %, mirrored %',a.id,(SELECT jsonb_agg(to_jsonb(e)) FROM creator_payment_entries e WHERE accounting_settlement_id=voucher); END IF;
 SET LOCAL ROLE authenticated;
 PERFORM tw_accounting_settlement_post(voucher,value,quote);
 IF (SELECT count(*) FROM creator_payment_entries WHERE accounting_settlement_id=voucher)<>1 THEN RAISE EXCEPTION 'Retry duplicated Media payment'; END IF;
 RESET ROLE;
 blocked:=false;BEGIN UPDATE creator_payment_entries SET original_amount=41 WHERE accounting_settlement_id=voucher;EXCEPTION WHEN raise_exception THEN blocked:=true;END;
 IF NOT blocked THEN RAISE EXCEPTION 'Media changed an Accounting payment';END IF;
 SET LOCAL ROLE authenticated;
 PERFORM tw_accounting_settlement_reverse(voucher,company,current_date,'QA reverse payment');
 IF EXISTS(SELECT 1 FROM creator_payment_entries WHERE accounting_settlement_id=voucher AND (status='paid' OR cleared_at IS NULL)) THEN RAISE EXCEPTION 'Reversal did not clear Media payment'; END IF;
 IF (SELECT coalesce(sum(original_amount),0) FROM creator_payment_entries WHERE assignment_id=a.id AND status='paid' AND cleared_at IS NULL)<>before_paid THEN RAISE EXCEPTION 'Reversal changed other Media payments';END IF;
 RAISE NOTICE 'PASS: source handoff, partial payment, idempotent retry, immutable mirror and reversal restore Media';
 value:=value||jsonb_build_object('amount','150','advanceRow',true,'lines','[]'::jsonb);
 PERFORM tw_accounting_settlement_post(advance,value,tw_accounting_settlement_quote(value));
 IF NOT EXISTS(SELECT 1 FROM creator_payment_entries WHERE accounting_settlement_id=advance AND original_amount=150 AND status='paid') THEN RAISE EXCEPTION 'Creator advance missing from Media';END IF;
 value:=value||jsonb_build_object('kind','payment_apply','parent',advance,'amount','80','advanceRow',false,'lines',jsonb_build_array(jsonb_build_object('id',cost,'amount','80')));
 PERFORM tw_accounting_settlement_post(applied,value,tw_accounting_settlement_quote(value));
 IF EXISTS(SELECT 1 FROM creator_payment_entries WHERE accounting_settlement_id=applied) THEN RAISE EXCEPTION 'Advance allocation duplicated paid cash in Media';END IF;
 value:=value||jsonb_build_object('kind','payment_refund','parent',NULL,'refundOf',advance,'amount','-20','advanceRow',true,'lines','[]'::jsonb);
 PERFORM tw_accounting_settlement_post(refund,value,tw_accounting_settlement_quote(value));
 IF (SELECT coalesce(sum(original_amount),0) FROM creator_payment_entries WHERE assignment_id=a.id AND status='paid' AND cleared_at IS NULL)<>before_paid+130 THEN RAISE EXCEPTION 'Refund did not reduce Media net paid';END IF;
 PERFORM tw_accounting_settlement_reverse(refund,company,current_date,'QA undo refund');
 PERFORM tw_accounting_settlement_reverse(applied,company,current_date,'QA undo allocation');
 PERFORM tw_accounting_settlement_reverse(advance,company,current_date,'QA undo advance');
 IF (SELECT coalesce(sum(original_amount),0) FROM creator_payment_entries WHERE assignment_id=a.id AND status='paid' AND cleared_at IS NULL)<>before_paid THEN RAISE EXCEPTION 'Advance/refund correction did not restore original balance';END IF;
 RESET ROLE;
 INSERT INTO tw_accounting_accounts(company_id,code,name,account_type,normal_balance,kind,active) VALUES(company,'300000','Equity','Equity','Credit','Group',true);
 INSERT INTO tw_accounting_accounts(company_id,code,parent_code,name,account_type,normal_balance,kind,active) VALUES(company,'313001','300000','Partners current','Equity','Credit','Posting',true);
 SET LOCAL ROLE authenticated;
 value:=value-'refundOf'||jsonb_build_object('kind','payment','amount','10','cash','313001','advanceRow',false,'lines',jsonb_build_array(jsonb_build_object('id',cost,'amount','10')));
 j:=tw_accounting_settlement_post(owner_payment,value,tw_accounting_settlement_quote(value));
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_journal_lines WHERE journal_id=j AND account_code='313001' AND credit=10) THEN RAISE EXCEPTION 'Owner-funded payment did not credit partner balance';END IF;
 PERFORM tw_accounting_settlement_reverse(owner_payment,company,current_date,'QA undo owner payment');
 -- Historical repair must adopt the existing Media entry, not duplicate it.
 RESET ROLE;
 SET CONSTRAINTS ALL DEFERRED;
 INSERT INTO creator_payment_entries(campaign_id,assignment_id,io_id,creator_name,original_currency,original_amount,original_total,original_fee,vat_percent,payment_currency,exchange_rate,payment_amount,status,source,payment_date,bank_reference)
 SELECT campaign_id,assignment_id,io_id,creator_name,original_currency,10,original_total,original_fee,vat_percent,payment_currency,exchange_rate,10,'paid','manual',current_date,'QA historical transfer' FROM creator_payment_entries WHERE accounting_settlement_id=owner_payment;
 owner_payment:=gen_random_uuid();
 SET LOCAL ROLE authenticated;
 PERFORM tw_accounting_settlement_post(owner_payment,value,tw_accounting_settlement_quote(value));
 RESET ROLE;
 UPDATE creator_payment_entries SET accounting_settlement_id=owner_payment WHERE assignment_id=a.id AND bank_reference='QA historical transfer' AND accounting_settlement_id IS NULL;
 SET CONSTRAINTS ALL IMMEDIATE;
 IF (SELECT count(*) FROM creator_payment_entries WHERE accounting_settlement_id=owner_payment)<>1 OR NOT EXISTS(SELECT 1 FROM creator_payment_entries WHERE accounting_settlement_id=owner_payment AND creator_payment_entries.source='manual' AND payment_amount=10 AND bank_reference='QA historical transfer') THEN RAISE EXCEPTION 'Historical linking duplicated or changed the existing Media payment';END IF;
 RAISE NOTICE 'PASS: historical reconciliation adopts the original Media entry without duplicate cash';
 RAISE NOTICE 'PASS: advances, allocation without double cash, refunds, reversal order and owner-funded payments';
END $$;

