BEGIN;
ALTER TABLE public.creator_payment_entries ADD COLUMN IF NOT EXISTS paying_auxiliary_id uuid REFERENCES public.tw_accounting_auxiliaries(id);
ALTER TABLE public.creator_payment_entries ADD COLUMN IF NOT EXISTS paying_account jsonb;

-- Same narrow bank directory for Receivables and creator Finance users.
CREATE OR REPLACE FUNCTION public.collection_receiving_accounts() RETURNS TABLE(id uuid,company_id uuid,company_name text,account_code text,number bigint,name text,bank_currency text,parent_auxiliary_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT (is_admin() OR has_permission('collections.read') OR has_permission('collections.write') OR has_permission('finance.read') OR has_permission('finance.write')) THEN RAISE EXCEPTION 'Finance or Collections access required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT x.id,x.company_id,c.name,'112001'::text,x.number,x.name,x.bank_currency,x.parent_auxiliary_id
 FROM tw_accounting_accounts a JOIN tw_accounting_companies c ON c.id=a.company_id
 JOIN tw_accounting_auxiliaries x ON x.company_id=a.company_id AND x.account_code=coalesce(a.auxiliary_source_code,a.code)
 WHERE a.code='112001' AND a.active AND a.has_auxiliary AND a.kind='Posting' AND x.active
 AND (x.parent_auxiliary_id IS NULL OR EXISTS(SELECT 1 FROM tw_accounting_auxiliaries p WHERE p.id=x.parent_auxiliary_id AND p.active)) ORDER BY c.name,x.number;
END $$;

CREATE OR REPLACE FUNCTION public.creator_paying_account(p_auxiliary uuid,p_currency text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a record;
BEGIN
 IF auth.uid() IS NULL OR NOT (is_admin() OR has_permission('finance.write')) THEN RAISE EXCEPTION 'Finance write access required' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM collection_receiving_accounts() WHERE id=p_auxiliary;
 IF a.id IS NULL THEN RAISE EXCEPTION 'Choose PY Acc. from active auxiliaries under 112001'; END IF;
 IF a.bank_currency IS NOT NULL AND a.bank_currency<>p_currency THEN RAISE EXCEPTION 'PY Acc. currency must match payment currency'; END IF;
 RETURN jsonb_build_object('auxiliary_id',a.id,'company_id',a.company_id,'company_name',a.company_name,'account_code','112001','auxiliary_number',a.number,'name',a.name,'currency',a.bank_currency);
END $$;
REVOKE ALL ON FUNCTION public.creator_paying_account(uuid,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.creator_paying_account(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_creator_payments_with_account(p_request uuid,p_rows jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r jsonb; bank jsonb; entry_key uuid; existing_aux uuid;
BEGIN
 -- Existing writer retains permission, issued-IO, amount, lock and retry checks.
 PERFORM record_creator_payments(p_request,p_rows);
 FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  entry_key:=md5(p_request::text||(r->>'assignmentId'))::uuid;
  SELECT paying_auxiliary_id INTO existing_aux FROM creator_payment_entries WHERE id=entry_key;
  IF existing_aux IS NOT NULL THEN
   IF existing_aux IS DISTINCT FROM (r->>'payingAuxiliaryId')::uuid THEN RAISE EXCEPTION 'Payment request already used with a different PY Acc.'; END IF;
  ELSE
   bank:=creator_paying_account((r->>'payingAuxiliaryId')::uuid,r->>'currency');
   UPDATE creator_payment_entries SET paying_auxiliary_id=(r->>'payingAuxiliaryId')::uuid,paying_account=bank WHERE id=entry_key;
  END IF;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.record_creator_payments_with_account(uuid,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.record_creator_payments_with_account(uuid,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_creator_payment_series_with_account(p_rows jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE item jsonb;
BEGIN
 IF auth.uid() IS NULL OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Enter 1 to 50 payments'; END IF;
 IF (SELECT count(DISTINCT value->>'requestId') FROM jsonb_array_elements(p_rows))<>jsonb_array_length(p_rows) THEN RAISE EXCEPTION 'Duplicate payment request'; END IF;
 PERFORM id FROM campaign_influencers WHERE id IN(SELECT (value->>'assignmentId')::uuid FROM jsonb_array_elements(p_rows)) ORDER BY id FOR UPDATE;
 FOR item IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  PERFORM record_creator_payments_with_account((item->>'requestId')::uuid,jsonb_build_array(item));
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.record_creator_payment_series_with_account(jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.record_creator_payment_series_with_account(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.revise_creator_payment_with_account(p_entry uuid,p_revision integer,p_amount numeric,p_date date,p_clear boolean,p_reason text,p_auxiliary uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE bank jsonb; e creator_payment_entries%ROWTYPE;
BEGIN
 -- Existing writer locks and audits the complete previous record, including PY Acc.
 PERFORM revise_creator_payment(p_entry,p_revision,p_amount,p_date,p_clear,p_reason);
 SELECT * INTO e FROM creator_payment_entries WHERE id=p_entry;
 IF NOT p_clear THEN
  IF p_auxiliary IS NULL AND e.paying_auxiliary_id IS NOT NULL THEN RAISE EXCEPTION 'Recorded PY Acc. cannot be cleared'; END IF;
  IF p_auxiliary IS NOT NULL THEN
   bank:=creator_paying_account(p_auxiliary,e.payment_currency);
   UPDATE creator_payment_entries SET paying_auxiliary_id=p_auxiliary,paying_account=bank WHERE id=p_entry;
  END IF;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.revise_creator_payment_with_account(uuid,integer,numeric,date,boolean,text,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.revise_creator_payment_with_account(uuid,integer,numeric,date,boolean,text,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.create_creator_payment_export_with_account(p_id uuid,p_campaign uuid,p_date date,p_csv text,p_rows jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r jsonb; bank jsonb; existing_aux uuid;
BEGIN
 PERFORM create_creator_payment_export(p_id,p_campaign,p_date,p_csv,p_rows);
 FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  bank:=creator_paying_account((r->>'payingAuxiliaryId')::uuid,r->>'currency');
  SELECT paying_auxiliary_id INTO existing_aux FROM creator_payment_entries WHERE batch_id=p_id AND assignment_id=(r->>'assignmentId')::uuid;
  IF existing_aux IS NOT NULL AND existing_aux IS DISTINCT FROM (r->>'payingAuxiliaryId')::uuid THEN RAISE EXCEPTION 'Export already uses another PY Acc.'; END IF;
  UPDATE creator_payment_entries SET paying_auxiliary_id=(r->>'payingAuxiliaryId')::uuid,paying_account=bank WHERE batch_id=p_id AND assignment_id=(r->>'assignmentId')::uuid AND paying_auxiliary_id IS NULL;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.create_creator_payment_export_with_account(uuid,uuid,date,text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.create_creator_payment_export_with_account(uuid,uuid,date,text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
