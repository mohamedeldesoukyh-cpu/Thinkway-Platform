BEGIN;
-- Read-only preparation. Posting continues through the existing atomic settlement workflow.
CREATE OR REPLACE FUNCTION public.tw_accounting_media_receipt_source(p_company uuid,p_invoices uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE ids uuid[]; party uuid; currency_code text; account_code text; label text;
 item jsonb; items jsonb; allocations jsonb := '[]'; total numeric := 0; invoice_id uuid;
BEGIN
 IF NOT tw_accounting_can_manage() THEN RAISE EXCEPTION 'Accounting management and verified MFA required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_companies WHERE id=p_company) THEN RAISE EXCEPTION 'Choose an Accounting company'; END IF;
 IF coalesce(cardinality(p_invoices),0) NOT BETWEEN 1 AND 100 OR array_position(p_invoices,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Select between 1 and 100 invoices'; END IF;
 SELECT array_agg(DISTINCT id) INTO ids FROM unnest(p_invoices) id;
 IF (SELECT count(*) FROM invoices WHERE id=ANY(ids)) <> cardinality(ids) THEN RAISE EXCEPTION 'An invoice was not found. Return to Collections and refresh.'; END IF;
 SELECT client_id,currency INTO party,currency_code FROM invoices WHERE id=ids[1];
 IF party IS NULL OR currency_code IS NULL OR EXISTS(SELECT 1 FROM invoices WHERE id=ANY(ids) AND (client_id IS DISTINCT FROM party OR currency IS DISTINCT FROM currency_code)) THEN
  RAISE EXCEPTION 'Select invoices for the same client and currency';
 END IF;
 items := tw_accounting_open_items(p_company,'client',party,currency_code,NULL);
 FOREACH invoice_id IN ARRAY ids LOOP
  SELECT value INTO item FROM jsonb_array_elements(items) WHERE value->>'id'=invoice_id::text;
  IF item IS NULL OR (item->>'outstanding')::numeric <= 0 THEN RAISE EXCEPTION 'A selected invoice is no longer open in this company. Refresh Collections and check that each invoice is posted and has an outstanding balance.'; END IF;
  IF account_code IS NOT NULL AND account_code IS DISTINCT FROM item->>'account' THEN RAISE EXCEPTION 'Selected invoices use different receivable accounts. Prepare separate receipts.'; END IF;
  account_code := item->>'account';
  total := total + (item->>'outstanding')::numeric;
  allocations := allocations || jsonb_build_array(jsonb_build_object('id',invoice_id,'amount',item->>'outstanding'));
 END LOOP;
 SELECT name INTO label FROM clients WHERE id=party;
 RETURN jsonb_build_object('party',party,'partyLabel',label,'currency',currency_code,'control',account_code,'documents',to_jsonb(ids),'allocations',allocations,'amount',total::text,'reference','','sourceLabel',label||' · '||cardinality(ids)||' selected invoice(s)');
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_media_receipt_source(uuid,uuid[]) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.tw_accounting_media_receipt_source(uuid,uuid[]) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
