BEGIN;
-- Save the campaign invoice and its supporting details in one transaction.
-- Reuse the existing permission, revision, posted-document and VAT guards.
CREATE OR REPLACE FUNCTION public.save_creator_payment_invoice_complete(
 p_assignment uuid,p_number text,p_date date,p_country text,p_vat boolean,
 p_revision integer,p_expected_vat numeric,p_override_reason text,p_details jsonb DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE invoice public.creator_supplier_invoices;
BEGIN
 IF p_details IS NOT NULL AND nullif(p_details->>'storage_path','') IS NOT NULL
 AND (nullif(trim(p_number),'') IS NULL OR p_date IS NULL) THEN
  RAISE EXCEPTION 'Enter the invoice number and date before attaching the invoice';
 END IF;
 IF nullif(p_details->>'due_date','') IS NOT NULL AND
 ((p_details->>'due_date')::date < p_date) THEN
  RAISE EXCEPTION 'Due date cannot be earlier than invoice date';
 END IF;
 PERFORM public.save_creator_payment_invoice(p_assignment,p_number,p_date,p_country,p_vat,p_revision,p_expected_vat,p_override_reason);
 IF p_details IS NOT NULL THEN
  SELECT * INTO STRICT invoice FROM public.creator_supplier_invoices
   WHERE assignment_id=p_assignment AND from_payment_register;
  PERFORM public.update_creator_invoice_details(invoice.id,invoice.revision,p_details);
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.save_creator_payment_invoice_complete(uuid,text,date,text,boolean,integer,numeric,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_creator_payment_invoice_complete(uuid,text,date,text,boolean,integer,numeric,text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
