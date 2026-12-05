BEGIN;
CREATE FUNCTION public.tw_accounting_funding_snapshot(p_value jsonb) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_build_object('auxiliary_id',a.id,'company_id',a.company_id,'company_name',c.name,'account_code',p_value->>'cash','auxiliary_number',a.number,'name',a.name,'currency',a.bank_currency)
 FROM tw_accounting_auxiliaries a JOIN tw_accounting_companies c ON c.id=a.company_id
 WHERE a.id=nullif(p_value->'auxiliaries'->>(p_value->>'cash'),'')::uuid AND a.company_id=(p_value->>'company')::uuid
$$;
REVOKE ALL ON FUNCTION public.tw_accounting_funding_snapshot(jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $$
DECLARE body text;needle text;
BEGIN
 body:=pg_get_functiondef('public.tw_accounting_settlement_post(uuid,jsonb,jsonb)'::regprocedure);
 needle:=$n$jsonb_build_object('accounting_voucher',p_id)$n$;
 IF strpos(body,needle)=0 THEN RAISE EXCEPTION 'Receipt metadata writer changed; review before applying'; END IF;
 body:=replace(body,needle,$n$jsonb_build_object('accounting_voucher',p_id,'receiving_account',tw_accounting_funding_snapshot(p_value),'bank_reference',p_value->>'instrumentNumber','bank',p_value->>'bank')$n$);
 body:=replace(body,$n$jsonb_build_object('accounting_voucher',p_id,'original_advance_amount',amount)$n$,$n$jsonb_build_object('accounting_voucher',p_id,'original_advance_amount',amount,'receiving_account',tw_accounting_funding_snapshot(p_value),'bank_reference',p_value->>'instrumentNumber','bank',p_value->>'bank')$n$);
 EXECUTE body;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
