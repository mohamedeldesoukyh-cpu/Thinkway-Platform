-- Keep sub-cent native equivalents of an entered display-currency price.
-- This widens storage only; it does not recalculate existing quotations.
ALTER TABLE public.quotation_items ALTER COLUMN revenue TYPE numeric(26,12);

CREATE OR REPLACE FUNCTION public.apply_quotation_creator_fx() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE cost_rate numeric; revenue_rate numeric;
BEGIN
  IF NEW.cost_fx_override IS NOT NULL AND NEW.cost_fx_override::jsonb->>'from' <> NEW.cost_currency THEN
    NEW.cost_fx_override:=NULL;
  END IF;
  IF NEW.revenue_fx_override IS NOT NULL AND NEW.revenue_fx_override::jsonb->>'from' <> NEW.cost_currency THEN
    NEW.revenue_fx_override:=NULL;
  END IF;
  cost_rate:=public.creator_fx_rate(NEW.cost_fx_override,NEW.cost_currency,'EGP',NEW.fx_rate_to_egp,1);
  revenue_rate:=public.creator_fx_rate(NEW.revenue_fx_override,NEW.cost_currency,'EGP',NEW.fx_rate_to_egp,1);
  NEW.cost_egp:=round(NEW.cost*cost_rate,2);
  NEW.revenue_egp:=round(NEW.revenue*revenue_rate,2);
  NEW.gp_value_egp:=NEW.revenue_egp-NEW.cost_egp;
  NEW.af_value_egp:=round(NEW.revenue_egp*NEW.af_pct/100,2);
  RETURN NEW;
END $$;

-- Conversion may store revenue directly in the quotation display currency.
-- Do not seed an original-currency override onto an already converted amount.
CREATE OR REPLACE FUNCTION public.seed_campaign_creator_fx() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.source_quotation_item_id IS NOT NULL THEN
    SELECT CASE WHEN q.cost_currency=NEW.currency_code THEN q.cost_fx_override ELSE NEW.cost_fx_override END,
           CASE WHEN q.cost_currency=NEW.currency_code THEN q.revenue_fx_override ELSE NEW.revenue_fx_override END
      INTO NEW.cost_fx_override,NEW.revenue_fx_override
    FROM public.quotation_items q WHERE q.id=NEW.source_quotation_item_id;
  END IF;
  RETURN NEW;
END $$;
