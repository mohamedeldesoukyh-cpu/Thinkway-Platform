BEGIN;
CREATE OR REPLACE FUNCTION public.tw_media_assignment_rate(p_line uuid,p_side text,p_currency text,p_base text,p_date date)
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE l campaign_lines%ROWTYPE;o text;native text;rates jsonb;source_rate numeric;target_rate numeric;
BEGIN
 IF p_currency=p_base THEN RETURN 1;END IF;
 SELECT * INTO l FROM campaign_lines WHERE id=p_line;
 IF NOT FOUND THEN RETURN resolve_effective_exchange_rate(p_currency,p_base,p_date);END IF;
 SELECT metadata->'fx_rates_to_egp' INTO rates FROM campaign_headers WHERE id=l.campaign_header_id;
 native:=CASE WHEN p_side='cost' THEN coalesce(nullif(l.cost_received_currency,''),l.currency_code) ELSE l.currency_code END;
 o:=CASE WHEN p_side='cost' THEN l.cost_fx_override ELSE l.revenue_fx_override END;
 IF p_currency=native THEN
   source_rate:=CASE WHEN native='EGP' THEN 1 ELSE coalesce(nullif(rates->>native,'')::numeric,resolve_effective_exchange_rate(native,'EGP',current_date)) END;
   target_rate:=CASE WHEN p_base='EGP' THEN 1 ELSE coalesce(nullif(rates->>p_base,'')::numeric,resolve_effective_exchange_rate(p_base,'EGP',current_date)) END;
   RETURN creator_fx_rate(o,native,p_base,source_rate,target_rate);
 END IF;
 RETURN resolve_effective_exchange_rate(p_currency,p_base,p_date);
END $$;
COMMIT;
