BEGIN;
ALTER TABLE public.tw_accounting_cost_invoices
 ADD COLUMN supplier_invoice_not_expected boolean NOT NULL DEFAULT false,
 ADD COLUMN supplier_invoice_expectation_reason text,
 ADD COLUMN supplier_invoice_expectation_by uuid REFERENCES public.profiles(id),
 ADD COLUMN supplier_invoice_expectation_at timestamptz;

CREATE FUNCTION public.tw_accounting_cost_invoice_expectation(p_company uuid,p_id uuid,p_version integer,p_not_expected boolean,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c tw_accounting_cost_invoices%ROWTYPE;
BEGIN
 IF NOT tw_accounting_can_manage() THEN RAISE EXCEPTION 'Accounting management and verified MFA required' USING ERRCODE='42501'; END IF;
 IF p_not_expected IS NULL OR p_reason IS NULL OR length(trim(p_reason)) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'Enter a reason between 3 and 500 characters'; END IF;
 SELECT * INTO c FROM tw_accounting_cost_invoices WHERE id=p_id AND company_id=p_company FOR UPDATE;
 IF NOT FOUND OR c.version IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'Cost invoice changed. Reload.' USING ERRCODE='40001'; END IF;
 IF c.status<>'internal' OR c.supplier_number IS NOT NULL THEN RAISE EXCEPTION 'Only internal costs without a supplier invoice can be updated'; END IF;
 UPDATE tw_accounting_cost_invoices SET supplier_invoice_not_expected=p_not_expected,
 supplier_invoice_expectation_reason=trim(p_reason),supplier_invoice_expectation_by=auth.uid(),
 supplier_invoice_expectation_at=now(),version=version+1 WHERE id=c.id RETURNING * INTO c;
 -- The existing accounting_audit trigger records the before/after values.
 RETURN to_jsonb(c);
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_cost_invoice_expectation(uuid,uuid,integer,boolean,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.tw_accounting_cost_invoice_expectation(uuid,uuid,integer,boolean,text) TO authenticated;

-- Preserve all existing balance/settlement logic; expose documentation separately.
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.tw_accounting_open_items(uuid,text,uuid,text,text)'::regprocedure) INTO definition;
 IF position('c.status' IN definition)=0 THEN RAISE EXCEPTION 'Unexpected open items definition';END IF;
 definition:=replace(definition,'account,c.status','account,c.status,c.supplier_invoice_not_expected');
 IF position('c.supplier_invoice_not_expected' IN definition)=0 THEN RAISE EXCEPTION 'Open item documentation field not added';END IF;
 EXECUTE definition;
 SELECT pg_get_functiondef('public.tw_accounting_filtered_cost_invoices(uuid,date,date,text,integer,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'''all'',''draft'',''internal'',''supplier'',''reversed''','''all'',''draft'',''internal'',''supplier'',''reversed'',''no_invoice''');
 definition:=replace(definition,'(p_status=''all'' OR c.status=p_status)',
 '(p_status=''all'' OR (p_status=''no_invoice'' AND c.status=''internal'' AND c.supplier_invoice_not_expected) OR (c.status=p_status AND (p_status<>''internal'' OR NOT c.supplier_invoice_not_expected)))');
 IF position('p_status=''no_invoice''' IN definition)=0 THEN RAISE EXCEPTION 'Documentation filter not added';END IF;
 EXECUTE definition;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
