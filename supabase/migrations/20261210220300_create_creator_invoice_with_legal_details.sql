BEGIN;
-- Explicit invoice entry only: generated internal costs must not overwrite profiles.
-- Invoker privileges retain the invoice insert RLS policy.
CREATE OR REPLACE FUNCTION public.create_creator_invoice_with_legal_details(p_invoice jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE v public.creator_supplier_invoices; saved public.creator_supplier_invoices;
BEGIN
 v:=jsonb_populate_record(NULL::public.creator_supplier_invoices,p_invoice);
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Finance access required'; END IF;
 SELECT * INTO saved FROM public.creator_supplier_invoices WHERE request_id=v.request_id;
 IF saved.id IS NOT NULL THEN
  IF saved.recorded_by<>auth.uid() OR saved.assignment_id<>v.assignment_id THEN RAISE EXCEPTION 'Invoice request conflict'; END IF;
  RETURN saved.id;
 END IF;
 INSERT INTO public.creator_supplier_invoices(request_id,assignment_id,status,invoice_number,invoice_date,due_date,country_code,currency,supplier_name,supplier_address,tax_registration_number,cr_number,vat_number,supplier_email,description,subtotal,vat_amount,confirmed,storage_path,notes,recorded_by)
 VALUES(v.request_id,v.assignment_id,v.status,v.invoice_number,v.invoice_date,v.due_date,v.country_code,v.currency,v.supplier_name,v.supplier_address,v.tax_registration_number,v.cr_number,v.vat_number,v.supplier_email,v.description,v.subtotal,v.vat_amount,coalesce(v.confirmed,false),v.storage_path,v.notes,auth.uid()) RETURNING * INTO saved;
 PERFORM public.update_creator_invoice_details(saved.id,saved.revision,p_invoice);
 RETURN saved.id;
END $$;
REVOKE ALL ON FUNCTION public.create_creator_invoice_with_legal_details(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_creator_invoice_with_legal_details(jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
