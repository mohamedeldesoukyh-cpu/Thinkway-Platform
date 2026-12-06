-- Development only; appended to the Accounting allocations fixture before ROLLBACK.
RESET ROLE;
DO $$
#variable_conflict use_column
DECLARE actor uuid;c uuid;a campaign_influencers%ROWTYPE;cost uuid:=gen_random_uuid();payment uuid:=gen_random_uuid();j uuid;adjustment uuid;v integer;q jsonb;value jsonb;entries jsonb;client_before jsonb;source uuid;failed boolean;cnt integer;
BEGIN
 SELECT p.id INTO actor FROM profiles p JOIN roles r ON r.id=p.role_id WHERE r.slug='super_admin' AND p.is_active LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2')::text,true);
 SELECT id INTO c FROM tw_accounting_companies WHERE name='QA receipt rollback' ORDER BY created_at DESC LIMIT 1;
 INSERT INTO tw_accounting_accounts(company_id,code,parent_code,name,account_type,normal_balance,kind,subledger,active) VALUES(c,'141001','100000','Input VAT','Asset','Debit','Control','Supplier / creator',true);
 SELECT * INTO STRICT a FROM campaign_influencers a WHERE trim(currency)='EGP' AND cost_before_vat>0
 AND NOT EXISTS(SELECT 1 FROM tw_accounting_cost_invoices c WHERE c.assignment_line_id=a.campaign_line_id)
 AND NOT EXISTS(SELECT 1 FROM creator_supplier_invoices i WHERE i.assignment_id=a.id)
 AND NOT EXISTS(SELECT 1 FROM creator_payment_entries e WHERE e.assignment_id=a.id)
 AND EXISTS(SELECT 1 FROM vendor_ios v WHERE v.assignment_id=a.id)
 AND (SELECT count(*) FROM campaign_influencers b WHERE b.campaign_line_id=a.campaign_line_id)=1 LIMIT 1;
 SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) INTO client_before FROM invoices i WHERE campaign_id=a.campaign_header_id;
 SET LOCAL ROLE authenticated;
 PERFORM tw_accounting_cost_save(jsonb_build_object('id',cost,'company',c,'version',NULL,'vendor',a.influencer_id,'date',current_date::text,'due','','currency','EGP','net',a.cost_before_vat::text,'tax','0','expense','722001','payable','211001','vat','141001','description','Rollback supplier sync','reference','Rollback supplier sync','supplierNumber','','supplierDate','','assignment',a.campaign_line_id));
 j:=tw_accounting_cost_post(cost,c,1,1);
 value:=jsonb_build_object('company',c,'kind','payment','party',a.influencer_id,'mediaAssignment',a.id,'currency','EGP','date',current_date::text,'amount',a.cost_before_vat::text,'cash','111001','control','211001','advance','131001','gain','712001','loss','722001','parent',NULL,'advanceRow',false,'method','bank_transfer','reference','Rollback original payment','lines',jsonb_build_array(jsonb_build_object('id',cost,'amount',a.cost_before_vat::text)));
 q:=tw_accounting_settlement_quote(value);PERFORM tw_accounting_settlement_post(payment,value,q);SET CONSTRAINTS ALL IMMEDIATE;
 RESET ROLE;SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) INTO entries FROM creator_payment_entries e WHERE assignment_id=a.id;SET LOCAL ROLE authenticated;
 SELECT version INTO v FROM tw_accounting_cost_invoices WHERE id=cost;
 adjustment:=tw_accounting_cost_reconcile(cost,c,v,current_date,'SYNC-ROLLBACK-1',current_date,a.cost_before_vat,round(a.cost_before_vat*.14,2),'141001','Supplier invoice VAT received');
 IF NOT EXISTS(SELECT 1 FROM campaign_influencers WHERE id=a.id AND cost_vat_percent=14 AND cost_after_vat=a.cost_before_vat+round(a.cost_before_vat*.14,2) AND vendor_payment_status='pending') THEN RAISE EXCEPTION 'Assignment VAT/outstanding status did not update'; END IF;
 IF EXISTS(SELECT 1 FROM campaign_lines WHERE id=a.campaign_line_id AND (cost_base IS DISTINCT FROM round(cost/CASE WHEN fx_rate>0 THEN fx_rate ELSE 1 END,2) OR profit_base IS DISTINCT FROM round(revenue_base-cost_base,2))) THEN RAISE EXCEPTION 'Base currency reporting totals stale'; END IF;
 IF NOT EXISTS(SELECT 1 FROM campaign_lines WHERE id=a.campaign_line_id AND cost_vat_percent=14) THEN RAISE EXCEPTION 'Assignment line did not update'; END IF;
 SELECT source_id INTO STRICT source FROM tw_accounting_media_postings WHERE cost_id=cost;
 IF NOT EXISTS(SELECT 1 FROM creator_supplier_invoices WHERE id=source AND invoice_number='SYNC-ROLLBACK-1' AND vat_amount=round(a.cost_before_vat*.14,2)) THEN RAISE EXCEPTION 'Media invoice missing'; END IF;
 IF (SELECT journal_id FROM tw_accounting_cost_invoices WHERE id=cost)<>j THEN RAISE EXCEPTION 'Original cost JV replaced'; END IF;
 IF (SELECT count(*) FROM tw_accounting_settlements WHERE id=payment)<>1 THEN RAISE EXCEPTION 'Payment duplicated'; END IF;
 RESET ROLE;
 IF entries IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM creator_payment_entries e WHERE assignment_id=a.id) THEN RAISE EXCEPTION 'Payment history changed'; END IF;
 IF client_before IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) FROM invoices i WHERE campaign_id=a.campaign_header_id) THEN RAISE EXCEPTION 'Client invoices changed'; END IF;
 SET LOCAL ROLE authenticated;
 SELECT count(*) INTO cnt FROM tw_accounting_journals WHERE company_id=c;
 failed:=false;BEGIN PERFORM tw_accounting_cost_reconcile(cost,c,v,current_date,'SYNC-ROLLBACK-1',current_date,a.cost_before_vat,round(a.cost_before_vat*.14,2),'141001','Stale retry');EXCEPTION WHEN OTHERS THEN failed:=true;END;
 IF NOT failed OR (SELECT count(*) FROM tw_accounting_journals WHERE company_id=c)<>cnt THEN RAISE EXCEPTION 'Stale retry duplicated adjustment'; END IF;
 SELECT version INTO v FROM tw_accounting_cost_invoices WHERE id=cost;
 PERFORM tw_accounting_cost_reconcile(cost,c,v,current_date,'SYNC-ROLLBACK-1',current_date,a.cost_before_vat,round(a.cost_before_vat*.14,2),'141001','Unchanged repeat');
 IF (SELECT count(*) FROM tw_accounting_journals WHERE company_id=c)<>cnt THEN RAISE EXCEPTION 'Unchanged save duplicated adjustment'; END IF;
 SELECT version INTO v FROM tw_accounting_cost_invoices WHERE id=cost;
 PERFORM tw_accounting_cost_reconcile(cost,c,v,current_date,'SYNC-ROLLBACK-1',current_date,a.cost_before_vat,0,'141001','Remove incorrect VAT');
 IF NOT EXISTS(SELECT 1 FROM campaign_influencers WHERE id=a.id AND cost_vat_amount=0 AND vendor_payment_status='paid') THEN RAISE EXCEPTION 'VAT removal/payment status failed'; END IF;
 SELECT version INTO v FROM tw_accounting_cost_invoices WHERE id=cost;
 failed:=false;BEGIN PERFORM tw_accounting_cost_reconcile(cost,c,v,current_date,'SYNC-ROLLBACK-1',current_date,a.cost_before_vat-1,0,'141001','Below paid total');EXCEPTION WHEN OTHERS THEN failed:=true;END;
 IF NOT failed OR (SELECT version FROM tw_accounting_cost_invoices WHERE id=cost)<>v THEN RAISE EXCEPTION 'Below-payment correction did not roll back'; END IF;
 IF (SELECT count(*) FROM creator_supplier_invoices WHERE assignment_id=a.id)<>1 THEN RAISE EXCEPTION 'Duplicate Media invoice'; END IF;
 q:=tw_accounting_media_source(c,'supplier_invoice',source);
 IF tw_accounting_media_post(c,'supplier_invoice',source,q->>'token')<>j THEN RAISE EXCEPTION 'Media repost duplicated original cost'; END IF;
 SELECT version INTO v FROM tw_accounting_cost_invoices WHERE id=cost;
 SELECT jsonb_build_object('number',voucher_number,'lines',(SELECT jsonb_agg(to_jsonb(l) ORDER BY line_number) FROM tw_accounting_journal_lines l WHERE journal_id=j)) INTO q FROM tw_accounting_journals WHERE id=j;
 PERFORM tw_accounting_cost_unpost(c,cost,v,'Correct existing supplier invoice');
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_journals WHERE id=j AND status='pending' AND voucher_number=q->>'number') OR q->'lines' IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(l) ORDER BY line_number) FROM tw_accounting_journal_lines l WHERE journal_id=j) THEN RAISE EXCEPTION 'Unpost did not preserve JV number/lines'; END IF;
 SELECT version INTO v FROM tw_accounting_cost_invoices WHERE id=cost;
 failed:=false;BEGIN PERFORM tw_accounting_cost_save(jsonb_build_object('id',cost,'company',c,'version',v,'supplierNumber','')); EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'A received supplier invoice cannot%' THEN RAISE; END IF;failed:=true;END; IF NOT failed THEN RAISE EXCEPTION 'Received invoice reverted to internal'; END IF;
 PERFORM tw_accounting_cost_save(jsonb_build_object('id',cost,'company',c,'version',v,'vendor',a.influencer_id,'date',current_date::text,'due','','currency','EGP','net',a.cost_before_vat::text,'tax',round(a.cost_before_vat*.14,2)::text,'expense','722001','payable','211001','vat','141001','description','Revised supplier invoice','reference','Rollback same JV correction','supplierNumber','SYNC-ROLLBACK-2','supplierDate',current_date::text,'assignment',a.campaign_line_id));
 SELECT version INTO v FROM tw_accounting_cost_invoices WHERE id=cost;
 IF tw_accounting_cost_post(cost,c,v,1)<>j THEN RAISE EXCEPTION 'Repost replaced original JV'; END IF;
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_journals WHERE id=j AND status='posted' AND voucher_number=q->>'number') THEN RAISE EXCEPTION 'Original JV not reactivated'; END IF;
 IF EXISTS(SELECT 1 FROM tw_accounting_journals WHERE company_id=c AND reference=(SELECT number FROM tw_accounting_cost_invoices WHERE id=cost) AND status='pending') THEN RAISE EXCEPTION 'Adjustment JV left pending'; END IF;
 IF (SELECT sum(l.debit-l.credit) FROM tw_accounting_journal_lines l JOIN tw_accounting_journals x ON x.id=l.journal_id WHERE x.company_id=c AND x.reference=(SELECT number FROM tw_accounting_cost_invoices WHERE id=cost) AND x.status='posted' AND l.account_code='141001')<>round(a.cost_before_vat*.14,2) THEN RAISE EXCEPTION 'VAT counted more than once after repost'; END IF;
 IF NOT EXISTS(SELECT 1 FROM creator_supplier_invoices WHERE id=source AND invoice_number='SYNC-ROLLBACK-2' AND vat_amount=round(a.cost_before_vat*.14,2)) THEN RAISE EXCEPTION 'Reposted invoice did not sync'; END IF;
 RESET ROLE;
 IF entries IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM creator_payment_entries e WHERE assignment_id=a.id) THEN RAISE EXCEPTION 'Repost changed payments'; END IF;
 RAISE NOTICE 'PASS: invoice receive/revise, VAT add/remove, paid status, unchanged payments/client invoices, stale/no-op retries, rollback, Media deduplication, unpost/repost same JV and adjustment totals';
END $$;




