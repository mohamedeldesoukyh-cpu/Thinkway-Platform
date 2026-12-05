BEGIN;
-- Receipt allocation already validates adjusted outstanding balances, including
-- debit notes. The correction floor applies only when invoice value or
-- correction state changes, not when a valid receipt updates amount_paid.
CREATE OR REPLACE FUNCTION public.guard_corrected_invoice_received_amount() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF (NEW.total IS DISTINCT FROM OLD.total OR NEW.regeneration_status IS DISTINCT FROM OLD.regeneration_status)
 AND EXISTS(SELECT 1 FROM tw_accounting_invoice_submissions WHERE invoice_id=OLD.id AND journal_id IS NOT NULL)
 AND NEW.regeneration_status<>'pending_regeneration' AND NEW.total<NEW.amount_paid THEN
  RAISE EXCEPTION 'Corrected invoice total cannot be less than the amount already received. Receipts and cash/bank journals are preserved.' USING ERRCODE='check_violation';
 END IF;
 IF OLD.regeneration_status='pending_regeneration' AND NEW.regeneration_status='active' AND NEW.amount_paid>0 THEN
  NEW.status:=CASE WHEN NEW.amount_paid>=NEW.total THEN 'paid'::invoice_status ELSE 'partial'::invoice_status END;
  NEW.collection_status:=CASE WHEN NEW.amount_paid>=NEW.total THEN 'collected' ELSE 'partial' END;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_corrected_invoice_received_amount() FROM PUBLIC,anon,authenticated,service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
