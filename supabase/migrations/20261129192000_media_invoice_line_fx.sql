BEGIN;
-- Preserve each invoice line's rate, including invoices with mixed custom rates.
CREATE FUNCTION public.tw_media_invoice_base_parts(p_invoice uuid,p_base text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE i invoices%ROWTYPE;r record;p jsonb;rate numeric;source_currency text;billed_rate numeric;
 net numeric:=0;tax numeric:=0;rev numeric:=0;ur numeric:=0;af numeric:=0;
 v numeric;u numeric;f numeric;w numeric;local_net numeric;local_rev numeric;local_ur numeric;
 foreign_net numeric:=0;foreign_tax numeric:=0;rows jsonb:='[]';
BEGIN
 SELECT * INTO STRICT i FROM invoices WHERE id=p_invoice;
 FOR r IN SELECT * FROM invoice_line_items WHERE invoice_id=p_invoice ORDER BY id LOOP
  source_currency:=r.metadata->'billing_fx'->>'source_currency';billed_rate:=nullif(r.metadata->'billing_fx'->>'rate','')::numeric;
  IF trim(i.currency)=p_base THEN rate:=1;
  ELSIF source_currency IS NOT NULL AND billed_rate>0 AND source_currency<>trim(i.currency) THEN
   rate:=tw_media_assignment_rate(r.campaign_line_id,'revenue',source_currency,p_base,i.issue_date)/billed_rate;
  ELSE rate:=tw_media_assignment_rate(r.campaign_line_id,'revenue',trim(i.currency),p_base,i.issue_date);END IF;
  IF rate IS NULL OR rate<=0 THEN RAISE EXCEPTION 'Media exchange rate is missing';END IF;
  p:=r.metadata->'accounting_components';v:=r.revenue_before_vat;u:=0;f:=0;
  IF p IS NOT NULL THEN
   w:=coalesce((p->>'assignment_revenue')::numeric,0)+coalesce((p->>'usage_rights_revenue')::numeric,0)+coalesce((p->>'agency_fee')::numeric,0);
   IF w<=0 THEN RAISE EXCEPTION 'Invalid saved invoice component breakdown';END IF;
   u:=round(v*(coalesce((p->>'assignment_revenue')::numeric,0)+coalesce((p->>'usage_rights_revenue')::numeric,0))/w,2);
   v:=round(v*coalesce((p->>'assignment_revenue')::numeric,0)/w,2);
   f:=r.revenue_before_vat-u;u:=u-v;
  END IF;
  local_net:=round(r.revenue_before_vat*rate,2);local_rev:=round(v*rate,2);local_ur:=round((v+u)*rate,2)-local_rev;
  rev:=rev+local_rev;ur:=ur+local_ur;af:=af+local_net-local_rev-local_ur;
  net:=net+local_net;tax:=tax+round(r.revenue_vat_amount*rate,2);
  foreign_net:=foreign_net+r.revenue_before_vat;foreign_tax:=foreign_tax+r.revenue_vat_amount;
  rows:=rows||jsonb_build_array(jsonb_build_object('line',r.id,'assignment',r.campaign_line_id,'rate',rate::text,'currency',trim(i.currency),'base',p_base,'net',local_net::text,'tax',round(r.revenue_vat_amount*rate,2)::text));
 END LOOP;
 IF jsonb_array_length(rows)=0 THEN
  rate:=resolve_effective_exchange_rate(trim(i.currency),p_base,i.issue_date);net:=round(i.subtotal*rate,2);tax:=round(i.tax_amount*rate,2);rev:=net;
 ELSE
  IF foreign_net<>i.subtotal OR foreign_tax<>i.tax_amount THEN RAISE EXCEPTION 'Invoice line totals do not match the invoice';END IF;
  rate:=CASE WHEN i.subtotal>0 THEN net/i.subtotal ELSE 1 END;
 END IF;
 RETURN jsonb_build_object('assignment_revenue',rev::text,'usage_rights_revenue',ur::text,'agency_fee',af::text,'net',net::text,'tax',tax::text,'rate',rate::text,'rows',rows);
END $$;
CREATE OR REPLACE FUNCTION public.tw_media_invoice_rate(p_invoice uuid,p_base text) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT (tw_media_invoice_base_parts(p_invoice,p_base)->>'rate')::numeric
$$;
REVOKE ALL ON FUNCTION public.tw_media_invoice_base_parts(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE src text; patched text; BEGIN
 src:=pg_get_functiondef('tw_accounting_invoice_mapping_preview(uuid,uuid,text,text,text)'::regprocedure);
 patched:=replace(src,'parts jsonb;','parts jsonb; fx_parts jsonb;');
 patched:=replace(patched,'parts:=tw_accounting_invoice_components(p_invoice);','parts:=tw_accounting_invoice_components(p_invoice);fx_parts:=tw_media_invoice_base_parts(p_invoice,base);');
 patched:=replace(patched,'round(i.subtotal*rate,2)+round(i.tax_amount*rate,2)','(fx_parts->>''net'')::numeric+(fx_parts->>''tax'')::numeric');
 patched:=replace(patched,'lc:=round(running*rate,2)-previous_local;','lc:=(fx_parts->>key)::numeric;');
 patched:=replace(patched,'round(i.tax_amount*rate,2)::text','fx_parts->>''tax''');
 patched:=replace(patched,'''components'',parts,','''components'',parts,''mediaFx'',fx_parts,');
 IF patched=src OR position('fx_parts:=tw_media_invoice_base_parts' IN patched)=0 THEN RAISE EXCEPTION 'Invoice mapping FX patch did not match';END IF;
 EXECUTE patched;
 src:=pg_get_functiondef('tw_accounting_post_mapped_invoice(uuid,uuid,integer,date,text,text,text,numeric,jsonb,jsonb)'::regprocedure);
 patched:=replace(src,'local_net:=round(i.subtotal*rate,2); local_tax:=round(i.tax_amount*rate,2);','local_net:=(plan->''mediaFx''->>''net'')::numeric; local_tax:=(plan->''mediaFx''->>''tax'')::numeric;');
 IF patched=src THEN RAISE EXCEPTION 'Invoice posting FX patch did not match';END IF;
 EXECUTE patched;
END $$;
COMMIT;
