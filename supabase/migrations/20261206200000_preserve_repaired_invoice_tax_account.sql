BEGIN;
-- A maintenance conversion must not move historical VAT merely because the
-- company's default tax mapping changed after the original invoice posting.
DO $$ DECLARE b text;BEGIN
 b:=pg_get_functiondef('tw_accounting_mixed_invoice_plan(uuid,uuid,jsonb)'::regprocedure);
 EXECUTE replace(b,'tw_accounting_mixed_invoice_plan(', 'tw_accounting_mixed_invoice_plan_before_preserved_tax(');
END $$;
REVOKE ALL ON FUNCTION tw_accounting_mixed_invoice_plan_before_preserved_tax(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION tw_accounting_mixed_invoice_plan(p_invoice uuid,p_company uuid,p_plan jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;vat text;items jsonb;a tw_accounting_accounts%ROWTYPE;
BEGIN
 result:=tw_accounting_mixed_invoice_plan_before_preserved_tax(p_invoice,p_company,p_plan);
 SELECT original_plan->>'preservedVatAccount' INTO vat FROM tw_accounting_invoice_bases WHERE invoice_id=p_invoice AND company_id=p_company;
 IF vat IS NULL THEN RETURN result;END IF;
 SELECT * INTO a FROM tw_accounting_accounts WHERE company_id=p_company AND code=vat;
 IF NOT FOUND OR NOT a.active OR a.account_type<>'Liability' OR a.normal_balance<>'Credit'
 OR NOT(a.kind='Posting' OR a.kind='Control' AND a.subledger='Customer') THEN RAISE EXCEPTION 'Restore the original invoice VAT account % before reposting',vat;END IF;
 SELECT jsonb_agg(CASE WHEN x->>'description'='Invoice output VAT' AND x->>'component' IS NULL
 THEN x||jsonb_build_object('account',vat,'auxiliaryId',NULL) ELSE x END ORDER BY n) INTO items FROM jsonb_array_elements(result->'lines') WITH ORDINALITY v(x,n);
 RETURN jsonb_set(result,'{lines}',items)||jsonb_build_object('preservedVatAccount',vat);
END $$;
REVOKE ALL ON FUNCTION tw_accounting_mixed_invoice_plan(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
