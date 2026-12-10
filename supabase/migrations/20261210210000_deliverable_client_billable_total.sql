-- Billable amounts include the full client commercial base, before VAT.
-- Existing invoice/period/accounting guards remain in force on every update.
CREATE OR REPLACE FUNCTION public.sync_assignment_deliverable_amounts()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE base numeric;
BEGIN
  base := coalesce(NEW.revenue_before_vat,0) + coalesce(NEW.usage_rights_amount,0);
  IF TG_OP='UPDATE' AND (OLD.locked_at IS NOT NULL OR OLD.invoice_line_item_id IS NOT NULL OR OLD.invoiced_amount>0)
    AND ROW(NEW.revenue_before_vat,NEW.usage_rights_amount,NEW.agency_fee_amount,NEW.agency_fee_percent)
      IS NOT DISTINCT FROM ROW(OLD.revenue_before_vat,OLD.usage_rights_amount,OLD.agency_fee_amount,OLD.agency_fee_percent) THEN
    NEW.billable_amount := OLD.billable_amount;
  ELSE
    NEW.billable_amount := round(base + coalesce(NEW.agency_fee_amount,
      round(base * coalesce(NEW.agency_fee_percent,0) / 100,2)),2);
  END IF;
  NEW.remaining_amount := greatest(NEW.billable_amount - coalesce(NEW.invoiced_amount,0)
    - coalesce(NEW.disputed_amount,0),0);
  RETURN NEW;
END;
$$;
