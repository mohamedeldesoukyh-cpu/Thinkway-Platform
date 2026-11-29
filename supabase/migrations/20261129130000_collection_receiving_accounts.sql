BEGIN;
-- A narrow Collections directory. No Accounting configuration or posting changes.
CREATE FUNCTION public.collection_receiving_accounts() RETURNS TABLE(id uuid,company_id uuid,company_name text,account_code text,number bigint,name text,bank_currency text,parent_auxiliary_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT (is_admin() OR has_permission('collections.read') OR has_permission('collections.write')) THEN RAISE EXCEPTION 'Collections access required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT x.id,x.company_id,c.name,'112001'::text,x.number,x.name,x.bank_currency,x.parent_auxiliary_id
 FROM tw_accounting_accounts a JOIN tw_accounting_companies c ON c.id=a.company_id
 JOIN tw_accounting_auxiliaries x ON x.company_id=a.company_id AND x.account_code=coalesce(a.auxiliary_source_code,a.code)
 WHERE a.code='112001' AND a.active AND a.has_auxiliary AND a.kind='Posting' AND x.active
 AND (x.parent_auxiliary_id IS NULL OR EXISTS(SELECT 1 FROM tw_accounting_auxiliaries p WHERE p.id=x.parent_auxiliary_id AND p.active))
 ORDER BY c.name,x.number;
END $$;
REVOKE ALL ON FUNCTION public.collection_receiving_accounts() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.collection_receiving_accounts() TO authenticated;
CREATE FUNCTION public.collection_receiving_account(p_auxiliary uuid,p_currency text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a record;
BEGIN
 IF auth.uid() IS NULL OR NOT (is_admin() OR has_permission('collections.write')) THEN RAISE EXCEPTION 'Collections write access required' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM collection_receiving_accounts() WHERE id=p_auxiliary;
 IF a.id IS NULL THEN RAISE EXCEPTION 'Choose an active receiving account under 112001'; END IF;
 IF a.bank_currency IS NOT NULL AND a.bank_currency<>p_currency THEN RAISE EXCEPTION 'Receiving account currency must match receipt currency'; END IF;
 RETURN jsonb_build_object('auxiliary_id',a.id,'company_id',a.company_id,'company_name',a.company_name,'account_code','112001','auxiliary_number',a.number,'name',a.name,'currency',a.bank_currency);
END $$;
REVOKE ALL ON FUNCTION public.collection_receiving_account(uuid,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.collection_receiving_account(uuid,text) TO authenticated;
CREATE FUNCTION public.record_collection_advance_with_account(p_request uuid,p_client uuid,p_campaign uuid,p_amount numeric,p_currency text,p_date date,p_method text,p_reference text,p_notes text,p_auxiliary uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result_id uuid; candidate record; receiving jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT (is_admin() OR has_permission('collections.write')) THEN RAISE EXCEPTION 'Collections write access required'; END IF;
 IF p_request IS NULL OR p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,2) OR p_date IS NULL OR p_date>CURRENT_DATE OR p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$' OR length(coalesce(p_notes,''))>2000 OR length(coalesce(p_reference,''))>120 THEN RAISE EXCEPTION 'Check the advance amount, currency, date and details'; END IF;
 IF NOT EXISTS(SELECT 1 FROM clients WHERE id=p_client) OR (p_campaign IS NOT NULL AND NOT EXISTS(SELECT 1 FROM campaign_headers WHERE id=p_campaign AND client_id=p_client)) THEN RAISE EXCEPTION 'Choose a campaign belonging to this client'; END IF;
 IF p_campaign IS NOT NULL THEN PERFORM 1 FROM campaign_headers WHERE id=p_campaign FOR UPDATE; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_request::text,0));
 SELECT id INTO result_id FROM payments WHERE receipt_request_id=p_request AND recorded_by=auth.uid();
 IF result_id IS NOT NULL THEN RETURN result_id; END IF;
 receiving:=collection_receiving_account(p_auxiliary,p_currency);
 INSERT INTO payments(client_id,amount,currency,status,payment_method,reference_number,paid_at,notes,recorded_by,advance_campaign_id,receipt_request_id,metadata)
 VALUES(p_client,p_amount,p_currency,'completed',p_method::payment_method,nullif(trim(p_reference),''),p_date::timestamp AT TIME ZONE 'UTC',nullif(trim(p_notes),''),auth.uid(),p_campaign,p_request,jsonb_build_object('original_advance_amount',p_amount,'receiving_account',receiving)) RETURNING id INTO result_id;
 INSERT INTO collection_audit_logs(entity_type,entity_id,action,actor_id,metadata) VALUES('payment',result_id,'advance_recorded',auth.uid(),jsonb_build_object('amount',p_amount,'campaign_id',p_campaign,'client_id',p_client));
 IF p_campaign IS NOT NULL THEN
   FOR candidate IN SELECT id FROM invoices WHERE campaign_header_id=p_campaign AND client_id=p_client AND currency=p_currency AND status<>'void' AND coalesce(regeneration_status,'active')='active' AND issue_date IS NOT NULL AND total>amount_paid ORDER BY issue_date,created_at,id LOOP
     PERFORM apply_campaign_advances(candidate.id);
   END LOOP;
 END IF;
 RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.record_collection_advance_with_account(uuid,uuid,uuid,numeric,text,date,text,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_collection_advance_with_account(uuid,uuid,uuid,numeric,text,date,text,text,text,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.settle_collection_advance_internal(p_id uuid,p_invoice uuid,p_amount numeric,p_revision integer) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p payments%ROWTYPE; i invoices%ROWTYPE; result_id uuid; previous_guard text;
BEGIN
 SELECT * INTO i FROM invoices WHERE id=p_invoice FOR UPDATE;
 SELECT * INTO p FROM payments WHERE id=p_id FOR UPDATE;
 IF p.id IS NULL OR i.id IS NULL OR p.invoice_id IS NOT NULL OR p.status<>'completed' OR p_revision IS NULL OR p.revision<>p_revision THEN RAISE EXCEPTION 'Advance changed. Reload before settling'; END IF;
 IF i.client_id<>p.client_id OR i.currency<>p.currency OR (p.advance_campaign_id IS NOT NULL AND p.advance_campaign_id IS DISTINCT FROM i.campaign_header_id) THEN RAISE EXCEPTION 'Choose an invoice for the same client, currency and linked campaign'; END IF;
 IF i.issue_date IS NULL OR i.status='void' OR coalesce(i.regeneration_status,'active')<>'active' THEN RAISE EXCEPTION 'An issued active invoice is required'; END IF;
 IF p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,2) OR p_amount>p.amount OR p_amount>i.total-i.amount_paid THEN RAISE EXCEPTION 'Amount exceeds the advance or open invoice balance'; END IF;
 previous_guard:=current_setting('thinkway.applying_advance',true);
 PERFORM set_config('thinkway.applying_advance','yes',true);
 IF p_amount=p.amount THEN
   UPDATE payments SET invoice_id=i.id,revision=revision+1 WHERE id=p.id;
   result_id:=p.id;
 ELSE
   UPDATE payments SET amount=amount-p_amount,revision=revision+1 WHERE id=p.id;
   INSERT INTO payments(invoice_id,client_id,amount,currency,status,payment_method,reference_number,paid_at,notes,recorded_by,advance_campaign_id,advance_source_id,metadata)
   VALUES(i.id,p.client_id,p_amount,p.currency,'completed',p.payment_method,p.reference_number,p.paid_at,p.notes,p.recorded_by,p.advance_campaign_id,coalesce(p.advance_source_id,p.id),jsonb_build_object('advance_receipt',p.document_number) || CASE WHEN p.metadata ? 'receiving_account' THEN jsonb_build_object('receiving_account',p.metadata->'receiving_account') ELSE '{}'::jsonb END) RETURNING id INTO result_id;
 END IF;
 INSERT INTO payment_allocations(payment_id,invoice_id,allocated_amount,currency_code) VALUES(result_id,i.id,p_amount,p.currency);
 INSERT INTO collection_audit_logs(entity_type,entity_id,action,actor_id,metadata) VALUES('payment',p.id,'advance_settled',auth.uid(),jsonb_build_object('before',to_jsonb(p),'invoice_id',i.id,'actual_payment_id',result_id,'amount',p_amount));
 UPDATE assignment_deliverables d SET collected_amount=round(coalesce(l.revenue_before_vat,l.unit_price)*least(1,(SELECT amount_paid/nullif(total,0) FROM invoices WHERE id=i.id)),2),billing_status=(CASE WHEN (SELECT amount_paid>=total FROM invoices WHERE id=i.id) THEN 'collected' WHEN (SELECT amount_paid>0 FROM invoices WHERE id=i.id) THEN 'partially_collected' ELSE 'invoiced' END)::public.assignment_deliverable_billing_status FROM invoice_line_items_operational l WHERE l.invoice_id=i.id AND d.id=l.assignment_deliverable_id;
 UPDATE campaign_lines SET billing_status=(CASE WHEN (SELECT amount_paid>=total FROM invoices WHERE id=i.id) THEN 'paid' ELSE 'partially_paid' END)::public.campaign_line_billing_status WHERE invoice_id=i.id AND billing_status IN ('invoiced','partially_paid','paid');
 PERFORM set_config('thinkway.applying_advance',coalesce(previous_guard,''),true);
 RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.settle_collection_advance_internal(uuid,uuid,numeric,integer) FROM PUBLIC,authenticated;


CREATE FUNCTION public.revise_collection_payment_with_account(p_id uuid,p_revision integer,p_amount numeric,p_date date,p_method text,p_reference text,p_notes text,p_reason text,p_auxiliary uuid) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE previous jsonb; currency_code text; receiving jsonb;
BEGIN
 SELECT metadata->'receiving_account',currency INTO previous,currency_code FROM payments WHERE id=p_id;
 IF p_auxiliary IS NOT NULL THEN receiving:=collection_receiving_account(p_auxiliary,currency_code);
 ELSIF previous IS NOT NULL THEN RAISE EXCEPTION 'The recorded receiving account cannot be cleared'; END IF;
 PERFORM revise_collection_payment(p_id,p_revision,p_amount,p_date,p_method,p_reference,p_notes,p_reason);
 IF p_auxiliary IS NOT NULL THEN
 UPDATE payments SET metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('receiving_account',receiving) WHERE id=p_id;
 INSERT INTO collection_audit_logs(entity_type,entity_id,action,actor_id,metadata) VALUES('payment',p_id,'receiving_account_revised',auth.uid(),jsonb_build_object('before',previous,'after',receiving,'reason',p_reason));
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.revise_collection_payment_with_account(uuid,integer,numeric,date,text,text,text,text,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.revise_collection_payment_with_account(uuid,integer,numeric,date,text,text,text,text,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
