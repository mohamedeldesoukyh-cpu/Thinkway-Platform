BEGIN;
-- Read the same side-specific rate as Media. Never use a revenue override for cost.
CREATE FUNCTION public.tw_media_assignment_rate(p_line uuid,p_side text,p_currency text,p_base text,p_date date)
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE l campaign_lines%ROWTYPE; o text; native text; rate numeric; target numeric;
BEGIN
 IF p_currency=p_base THEN RETURN 1; END IF;
 SELECT * INTO l FROM campaign_lines WHERE id=p_line;
 IF NOT FOUND THEN RETURN resolve_effective_exchange_rate(p_currency,p_base,p_date); END IF;
 o:=CASE WHEN p_side='cost' THEN l.cost_fx_override ELSE l.revenue_fx_override END;
 native:=l.currency_code;
 target:=resolve_effective_exchange_rate(native,p_base,current_date);
 IF p_side='cost' AND p_currency=coalesce(nullif(l.cost_received_currency,''),native) AND p_currency<>native
    AND l.cost_received>0 THEN
   RETURN (l.cost_before_vat/l.cost_received)*target;
 END IF;
 IF p_currency=native THEN
   RETURN creator_fx_rate(o,native,p_base,resolve_effective_exchange_rate(native,'EGP',current_date),resolve_effective_exchange_rate(p_base,'EGP',current_date));
 END IF;
 RETURN resolve_effective_exchange_rate(p_currency,p_base,p_date);
END $$;

CREATE FUNCTION public.tw_media_invoice_rate(p_invoice uuid,p_base text) RETURNS numeric
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE i invoices%ROWTYPE; r record; rate numeric; selected_rate numeric; source_currency text; billed_rate numeric;
BEGIN
 SELECT * INTO STRICT i FROM invoices WHERE id=p_invoice;
 IF trim(i.currency)=p_base THEN RETURN 1; END IF;
 FOR r IN SELECT * FROM invoice_line_items WHERE invoice_id=p_invoice AND revenue_before_vat<>0 LOOP
   source_currency:=r.metadata->'billing_fx'->>'source_currency';
   billed_rate:=nullif(r.metadata->'billing_fx'->>'rate','')::numeric;
   IF source_currency IS NOT NULL AND billed_rate>0 AND source_currency<>trim(i.currency) THEN
     rate:=tw_media_assignment_rate(r.campaign_line_id,'revenue',source_currency,p_base,i.issue_date)/billed_rate;
   ELSE
     rate:=tw_media_assignment_rate(r.campaign_line_id,'revenue',trim(i.currency),p_base,i.issue_date);
   END IF;
   IF selected_rate IS NOT NULL AND abs(rate-selected_rate)>0.00000001 THEN
     RAISE EXCEPTION 'Invoice contains different Media exchange rates. Split the invoice by rate before posting; no system rate has been substituted.';
   END IF;
   selected_rate:=rate;
 END LOOP;
 RETURN coalesce(selected_rate,resolve_effective_exchange_rate(trim(i.currency),p_base,i.issue_date));
END $$;

CREATE FUNCTION public.tw_media_document_rate(p_type text,p_id uuid,p_currency text,p_base text,p_date date) RETURNS numeric
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE line_id uuid;
BEGIN
 IF p_type='client_invoice' THEN RETURN tw_media_invoice_rate(p_id,p_base); END IF;
 IF p_type='supplier_invoice' THEN
   SELECT a.campaign_line_id INTO line_id FROM creator_supplier_invoices s JOIN campaign_influencers a ON a.id=s.assignment_id WHERE s.id=p_id;
 ELSIF p_type='internal_cost' THEN
   SELECT assignment_line_id INTO line_id FROM tw_accounting_cost_invoices WHERE id=p_id;
 ELSE RETURN resolve_effective_exchange_rate(p_currency,p_base,p_date);
 END IF;
 RETURN tw_media_assignment_rate(line_id,'cost',p_currency,p_base,p_date);
END $$;
REVOKE ALL ON FUNCTION public.tw_media_assignment_rate(uuid,text,text,text,date),public.tw_media_invoice_rate(uuid,text),public.tw_media_document_rate(text,uuid,text,text,date) FROM PUBLIC,anon,authenticated,service_role;

-- Patch only rate resolution; retain the current permission, locking, pending-JV,
-- receipt preservation and journal-balancing logic in these existing functions.
DO $$ DECLARE f record; original text; updated text; BEGIN
 FOR f IN SELECT oid,proname FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN
 ('tw_accounting_media_source','tw_accounting_invoice_mapping_preview','tw_accounting_post_mapped_invoice','tw_accounting_invoice_accrual_plan') LOOP
   original:=pg_get_functiondef(f.oid);
   IF f.proname='tw_accounting_media_source' THEN
     updated:=replace(original,'resolve_effective_exchange_rate(s->>''currency'',base,(s->>''date'')::date)',
       'tw_media_document_rate(p_type,p_id,s->>''currency'',base,(s->>''date'')::date)');
   ELSIF f.proname='tw_accounting_invoice_accrual_plan' THEN
     updated:=replace(original,'resolve_effective_exchange_rate(item->>''currency'',c.base_currency,i.issue_date)',
       'tw_media_assignment_rate((item->>''assignment'')::uuid,''cost'',item->>''currency'',c.base_currency,i.issue_date)');
   ELSE
     updated:=replace(original,'resolve_effective_exchange_rate(trim(i.currency),base,i.issue_date)',
       'tw_media_invoice_rate(p_invoice,base)');
   END IF;
   IF updated=original THEN RAISE EXCEPTION 'Expected rate resolution not found in %',f.proname; END IF;
   EXECUTE updated;
 END LOOP;
END $$;
COMMIT;
