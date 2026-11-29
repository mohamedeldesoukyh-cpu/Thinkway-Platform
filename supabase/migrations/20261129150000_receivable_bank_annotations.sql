BEGIN;
-- Bank routing for future automation is an annotation, never an edit to a posted receipt.
CREATE TABLE IF NOT EXISTS public.collection_receiving_account_selections (
 payment_id uuid PRIMARY KEY REFERENCES public.payments(id) ON DELETE RESTRICT,
 auxiliary_id uuid NOT NULL REFERENCES public.tw_accounting_auxiliaries(id),
 account jsonb NOT NULL, revision integer NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid REFERENCES public.profiles(id)
);
ALTER TABLE public.collection_receiving_account_selections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.collection_receiving_account_selections FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.collection_receiving_account_selections TO authenticated;
DROP POLICY IF EXISTS collection_bank_read ON public.collection_receiving_account_selections;
CREATE POLICY collection_bank_read ON public.collection_receiving_account_selections FOR SELECT TO authenticated
 USING (is_admin() OR has_permission('collections.read') OR has_permission('collections.write'));

CREATE OR REPLACE FUNCTION public.collection_effective_receiving_account(p_payment uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
 SELECT coalesce(s.account,p.metadata->'receiving_account') FROM payments p LEFT JOIN collection_receiving_account_selections s ON s.payment_id=p.id WHERE p.id=p_payment
$$;
REVOKE ALL ON FUNCTION public.collection_effective_receiving_account(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.set_collection_receiving_account(p_payment uuid,p_payment_revision integer,p_bank_revision integer,p_auxiliary uuid,p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p payments%ROWTYPE; previous collection_receiving_account_selections%ROWTYPE; bank jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT (is_admin() OR has_permission('collections.write')) THEN RAISE EXCEPTION 'Collections write access required'; END IF;
 SELECT * INTO p FROM payments WHERE id=p_payment FOR UPDATE;
 IF p.id IS NULL OR p.status<>'completed' OR p.revision IS DISTINCT FROM p_payment_revision THEN RAISE EXCEPTION 'Receipt changed. Reload before editing'; END IF;
 SELECT * INTO previous FROM collection_receiving_account_selections WHERE payment_id=p.id;
 IF coalesce(previous.revision,0) IS DISTINCT FROM p_bank_revision THEN RAISE EXCEPTION 'Rec. Bank Acc. changed. Reload before editing'; END IF;
 IF length(trim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Enter a correction reason'; END IF;
 bank:=collection_receiving_account(p_auxiliary,p.currency);
 INSERT INTO collection_receiving_account_selections(payment_id,auxiliary_id,account,revision,updated_by)
 VALUES(p.id,p_auxiliary,bank,1,auth.uid()) ON CONFLICT(payment_id) DO UPDATE SET auxiliary_id=excluded.auxiliary_id,account=excluded.account,revision=collection_receiving_account_selections.revision+1,updated_by=auth.uid(),updated_at=now();
 INSERT INTO collection_audit_logs(entity_type,entity_id,action,actor_id,metadata) VALUES('payment',p.id,'receiving_account_revised',auth.uid(),jsonb_build_object('before',coalesce(previous.account,p.metadata->'receiving_account'),'after',bank,'reason',p_reason,'annotation_only',true));
END $$;
REVOKE ALL ON FUNCTION public.set_collection_receiving_account(uuid,integer,integer,uuid,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.set_collection_receiving_account(uuid,integer,integer,uuid,text) TO authenticated;

DROP FUNCTION IF EXISTS public.revise_collection_payment_with_account(uuid,integer,numeric,date,text,text,text,text,uuid);
CREATE OR REPLACE FUNCTION public.revise_collection_payment_with_account(p_id uuid,p_revision integer,p_amount numeric,p_date date,p_method text,p_reference text,p_notes text,p_reason text,p_auxiliary uuid,p_bank_revision integer DEFAULT 0) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE p payments%ROWTYPE; expected_revision integer;
BEGIN
 IF auth.uid() IS NULL OR NOT (is_admin() OR has_permission('collections.write')) THEN RAISE EXCEPTION 'Collections write access required'; END IF;
 SELECT * INTO p FROM payments WHERE id=p_id;
 IF p.id IS NULL OR p.revision IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'Receipt changed. Reload before editing'; END IF;
 expected_revision:=p_revision;
 -- A bank-only correction does not invoke the financial receipt writer.
 IF p.amount IS DISTINCT FROM p_amount OR (p.paid_at AT TIME ZONE 'UTC')::date IS DISTINCT FROM p_date OR p.payment_method::text IS DISTINCT FROM p_method OR nullif(trim(p.reference_number),'') IS DISTINCT FROM nullif(trim(p_reference),'') OR nullif(trim(p.notes),'') IS DISTINCT FROM nullif(trim(p_notes),'') THEN
  PERFORM revise_collection_payment(p_id,p_revision,p_amount,p_date,p_method,p_reference,p_notes,p_reason);
  expected_revision:=p_revision+1;
 END IF;
 IF p_auxiliary IS NOT NULL THEN
  PERFORM set_collection_receiving_account(p_id,expected_revision,p_bank_revision,p_auxiliary,p_reason);
 ELSIF p.metadata ? 'receiving_account' OR EXISTS(SELECT 1 FROM collection_receiving_account_selections WHERE payment_id=p_id) THEN RAISE EXCEPTION 'Recorded receiving account cannot be cleared'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.revise_collection_payment_with_account(uuid,integer,numeric,date,text,text,text,text,uuid,integer) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.revise_collection_payment_with_account(uuid,integer,numeric,date,text,text,text,text,uuid,integer) TO authenticated;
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
   VALUES(i.id,p.client_id,p_amount,p.currency,'completed',p.payment_method,p.reference_number,p.paid_at,p.notes,p.recorded_by,p.advance_campaign_id,coalesce(p.advance_source_id,p.id),jsonb_build_object('advance_receipt',p.document_number) || CASE WHEN collection_effective_receiving_account(p.id) IS NOT NULL THEN jsonb_build_object('receiving_account',collection_effective_receiving_account(p.id)) ELSE '{}'::jsonb END) RETURNING id INTO result_id;
 END IF;
 INSERT INTO payment_allocations(payment_id,invoice_id,allocated_amount,currency_code) VALUES(result_id,i.id,p_amount,p.currency);
 INSERT INTO collection_audit_logs(entity_type,entity_id,action,actor_id,metadata) VALUES('payment',p.id,'advance_settled',auth.uid(),jsonb_build_object('before',to_jsonb(p),'invoice_id',i.id,'actual_payment_id',result_id,'amount',p_amount));
 UPDATE assignment_deliverables d SET collected_amount=round(coalesce(l.revenue_before_vat,l.unit_price)*least(1,(SELECT amount_paid/nullif(total,0) FROM invoices WHERE id=i.id)),2),billing_status=(CASE WHEN (SELECT amount_paid>=total FROM invoices WHERE id=i.id) THEN 'collected' WHEN (SELECT amount_paid>0 FROM invoices WHERE id=i.id) THEN 'partially_collected' ELSE 'invoiced' END)::public.assignment_deliverable_billing_status FROM invoice_line_items_operational l WHERE l.invoice_id=i.id AND d.id=l.assignment_deliverable_id;
 UPDATE campaign_lines SET billing_status=(CASE WHEN (SELECT amount_paid>=total FROM invoices WHERE id=i.id) THEN 'paid' ELSE 'partially_paid' END)::public.campaign_line_billing_status WHERE invoice_id=i.id AND billing_status IN ('invoiced','partially_paid','paid');
 PERFORM set_config('thinkway.applying_advance',coalesce(previous_guard,''),true);
 RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.settle_collection_advance_internal(uuid,uuid,numeric,integer) FROM PUBLIC,authenticated;



NOTIFY pgrst,'reload schema';
COMMIT;
