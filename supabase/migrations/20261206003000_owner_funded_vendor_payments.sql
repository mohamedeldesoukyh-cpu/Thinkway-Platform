BEGIN;
CREATE FUNCTION public.tw_accounting_require_settlement_funding(p_company uuid,p_account text,p_kind text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF p_account='313001' AND p_kind IN('payment','payment_refund') THEN
  PERFORM tw_accounting_require_account(p_company,p_account,'Posting','Equity','Credit');
 ELSE
  PERFORM tw_accounting_require_account(p_company,p_account,'Posting','Asset','Debit');
  IF p_account NOT LIKE '11%' THEN RAISE EXCEPTION 'Choose cash/bank, or the partner current account for an owner-funded vendor payment'; END IF;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_require_settlement_funding(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
DO $$
DECLARE body text; needle text;
BEGIN
 body:=replace(pg_get_functiondef('public.tw_accounting_settlement_quote(jsonb)'::regprocedure),chr(13),'');
 needle:=$n$PERFORM tw_accounting_require_account(company,p_value->>'cash','Posting','Asset','Debit');
 IF p_value->>'cash' NOT LIKE '11%' THEN RAISE EXCEPTION 'Select a cash/bank account in class 11'; END IF;$n$;
 IF strpos(body,needle)=0 THEN RAISE EXCEPTION 'Settlement funding validation changed; review before applying'; END IF;
 EXECUTE replace(body,needle,$n$PERFORM tw_accounting_require_settlement_funding(company,p_value->>'cash',kind);$n$);
 body:=replace(pg_get_functiondef('public.tw_accounting_refund_quote(jsonb)'::regprocedure),chr(13),'');
 needle:=$n$PERFORM tw_accounting_require_account(c.id,p_value->>'cash','Posting','Asset','Debit');IF p_value->>'cash' NOT LIKE '11%' THEN RAISE EXCEPTION 'Choose a cash or bank account';END IF;$n$;
 IF strpos(body,needle)=0 THEN RAISE EXCEPTION 'Refund funding validation changed; review before applying'; END IF;
 EXECUTE replace(body,needle,$n$PERFORM tw_accounting_require_settlement_funding(c.id,p_value->>'cash',p_value->>'kind');$n$);
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
