BEGIN;
-- A transaction-local capability, checked against the locked Accounting cost.
-- This permits only derived vendor-side updates; client documents and cash are untouched.
CREATE FUNCTION public.tw_accounting_cost_sync_allowed(p_table text,p_old jsonb,p_new jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c tw_accounting_cost_invoices%ROWTYPE; fields text[]; line uuid;
BEGIN
 IF nullif(current_setting('tw.accounting_cost_sync',true),'') IS NULL OR NOT tw_accounting_can_manage() THEN RETURN false; END IF;
 SELECT * INTO c FROM tw_accounting_cost_invoices WHERE id=nullif(current_setting('tw.accounting_cost_sync',true),'')::uuid AND status IN('internal','supplier');
 IF NOT FOUND OR c.assignment_line_id IS NULL THEN RETURN false; END IF;
 line:=CASE WHEN p_table='campaign_lines' THEN (p_old->>'id')::uuid ELSE (p_old->>'campaign_line_id')::uuid END;
 IF line IS DISTINCT FROM c.assignment_line_id THEN RETURN false; END IF;
 IF p_table='campaign_lines' THEN fields:=ARRAY['updated_at','cost','cost_before_vat','cost_received','cost_vat_percent','cost_vat_exempt','cost_vat_amount','cost_after_vat','profit','profit_margin','markup_margin'];
 ELSIF p_table='campaign_influencers' THEN
  IF (p_old->>'influencer_id')::uuid<>c.vendor_id THEN RETURN false; END IF;
  fields:=ARRAY['updated_at','cost_before_vat','cost_vat_percent','cost_vat_amount','cost_after_vat','vendor_payment_status','vendor_paid_at'];
 ELSIF p_table IN('assignment_deliverables','assignment_post_schedule') THEN fields:=ARRAY['updated_at','cost_before_vat','cost_vat_percent','cost_vat_exempt','cost_vat_amount','cost_after_vat'];
 ELSE RETURN false;
 END IF;
 RETURN (p_old-fields)=(p_new-fields);
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_cost_sync_allowed(text,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

DO $$ DECLARE n text; b text; BEGIN
 FOREACH n IN ARRAY ARRAY['guard_posted_campaign_edit','guard_assignment_document_commercials','enforce_campaign_line_billing_lock','enforce_financial_period_lock','compute_campaign_line_financials','sync_assignment_cost_vat','sync_unposted_assignment_supplier_invoice'] LOOP
  SELECT pg_get_functiondef(oid) INTO STRICT b FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=n;
  IF position('BEGIN' IN b)=0 THEN RAISE EXCEPTION 'Unexpected definition: %',n; END IF;
  b:=overlay(b placing E'BEGIN\n IF TG_OP=''UPDATE'' AND public.tw_accounting_cost_sync_allowed(TG_TABLE_NAME,to_jsonb(OLD),to_jsonb(NEW)) THEN RETURN NEW; END IF;' from position('BEGIN' IN b) for 5);
  EXECUTE b;
 END LOOP;
END $$;

CREATE FUNCTION public.tw_accounting_sync_supplier_cost(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c tw_accounting_cost_invoices%ROWTYPE; a campaign_influencers%ROWTYPE; l campaign_lines%ROWTYPE;
 i creator_supplier_invoices%ROWTYPE; b tw_accounting_media_postings%ROWTYPE; n integer; paid numeric; rate numeric; fx numeric; net numeric; tax numeric; old_scope text; old_source text;
BEGIN
 IF NOT tw_accounting_can_manage() THEN RAISE EXCEPTION 'Accounting management and verified MFA required' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT c FROM tw_accounting_cost_invoices WHERE id=p_id FOR UPDATE;
 IF c.status NOT IN('internal','supplier') OR c.assignment_line_id IS NULL THEN RETURN; END IF;
 SELECT * INTO STRICT l FROM campaign_lines WHERE id=c.assignment_line_id FOR UPDATE;
 PERFORM pg_advisory_xact_lock(hashtextextended('campaign-accounting:'||l.campaign_header_id::text,0));
 SELECT count(*) INTO n FROM campaign_influencers WHERE campaign_line_id=l.id;
 IF n<>1 THEN RAISE EXCEPTION 'This cost needs one unambiguous creator assignment. Resolve the assignment links before receiving the invoice.'; END IF;
 SELECT * INTO STRICT a FROM campaign_influencers WHERE campaign_line_id=l.id AND influencer_id=c.vendor_id FOR UPDATE;
 IF trim(a.currency)<>c.currency THEN RAISE EXCEPTION 'Invoice currency must match the linked creator assignment'; END IF;
 -- Never treat a partial invoice as the full assignment or merge unrelated costs.
 IF EXISTS(SELECT 1 FROM tw_accounting_cost_invoices WHERE id<>c.id AND assignment_line_id=l.id AND status<>'reversed') THEN
  RAISE EXCEPTION 'Multiple costs share this assignment. Review their allocation before synchronizing the full assignment total.';
 END IF;
 IF EXISTS(SELECT 1 FROM creator_payment_entries WHERE assignment_id=a.id AND status='exported' AND cleared_at IS NULL) THEN RAISE EXCEPTION 'Confirm or cancel the pending bank export before revising this supplier invoice'; END IF;
 SELECT coalesce(sum(original_amount),0) INTO paid FROM creator_payment_entries WHERE assignment_id=a.id AND status='paid' AND cleared_at IS NULL;
 IF a.vendor_payment_status='paid' AND NOT EXISTS(SELECT 1 FROM creator_payment_entries WHERE assignment_id=a.id) THEN RAISE EXCEPTION 'Reconcile the legacy payment history before revising this creator invoice'; END IF;
 IF paid>c.net+c.tax THEN RAISE EXCEPTION 'Revised invoice total is below payments already recorded. Review the payment allocation first.'; END IF;
 rate:=round(c.tax/c.net*100,3);
 IF round(c.net*rate/100,2)<>c.tax THEN RAISE EXCEPTION 'Invoice VAT cannot be represented by the assignment tax rate. Review the invoice rounding before saving.'; END IF;
 fx:=CASE WHEN trim(l.currency_code)=c.currency THEN 1 ELSE coalesce(nullif(l.cost_fx_override,'')::numeric,l.cost_before_vat/nullif(a.cost_before_vat,0)) END;
 IF fx IS NULL OR fx<=0 THEN RAISE EXCEPTION 'Set the assignment cost exchange rate before receiving this invoice'; END IF;
 net:=round(c.net*fx,2);tax:=round(c.tax*fx,2);
 SELECT * INTO b FROM tw_accounting_media_postings WHERE cost_id=c.id FOR UPDATE;
 IF b.source_id IS NOT NULL THEN SELECT * INTO STRICT i FROM creator_supplier_invoices WHERE id=b.source_id AND assignment_id=a.id FOR UPDATE;
 ELSE
  SELECT count(*) INTO n FROM creator_supplier_invoices WHERE assignment_id=a.id;
  IF n>1 THEN RAISE EXCEPTION 'Multiple Media supplier invoices exist. Link the correct invoice before receiving it in Accounting.'; END IF;
  SELECT * INTO i FROM creator_supplier_invoices WHERE assignment_id=a.id FOR UPDATE;
  IF i.id IS NOT NULL AND EXISTS(SELECT 1 FROM tw_accounting_media_postings WHERE source_id=i.id AND (cost_id IS DISTINCT FROM c.id OR company_id<>c.company_id)) THEN RAISE EXCEPTION 'Media invoice already belongs to another Accounting cost'; END IF;
 END IF;
 old_scope:=current_setting('tw.accounting_cost_sync',true);old_source:=current_setting('tw.media_posting_write',true);
 PERFORM set_config('tw.accounting_cost_sync',c.id::text,true);
 UPDATE campaign_lines SET cost=net,cost_before_vat=net,cost_received=CASE WHEN metadata->>'vendor_native_cost'='true' THEN c.net ELSE cost_received END,
  cost_vat_percent=rate,cost_vat_exempt=c.tax=0,cost_vat_amount=tax,cost_after_vat=net+tax,
  profit=round(coalesce(revenue,0)-net,2),profit_margin=CASE WHEN revenue>0 THEN round((revenue-net)/revenue*100,4) ELSE 0 END,
  markup_margin=CASE WHEN net>0 THEN round((coalesce(revenue,0)-net)/net*100,4) ELSE 0 END WHERE id=l.id;
 UPDATE creator_payment_terms SET fee=c.net,vat=rate,updated_at=now(),updated_by=auth.uid() WHERE assignment_id=a.id;
 UPDATE campaign_influencers SET cost_before_vat=c.net,cost_vat_percent=rate,cost_vat_amount=c.tax,cost_after_vat=c.net+c.tax,
  vendor_payment_status=(CASE WHEN paid>=c.net+c.tax THEN 'paid' WHEN paid>0 THEN 'pending' ELSE 'unpaid' END)::vendor_payment_status,
  vendor_paid_at=CASE WHEN paid<c.net+c.tax THEN NULL ELSE vendor_paid_at END WHERE id=a.id;
 -- Allocate costs proportionally with cumulative rounding so child totals equal the assignment.
 WITH w AS (SELECT id,coalesce(cost_before_vat,0) weight,sum(coalesce(cost_before_vat,0)) OVER(ORDER BY id) running,sum(coalesce(cost_before_vat,0)) OVER() total,row_number() OVER(ORDER BY id) pos,count(*) OVER() cnt FROM assignment_deliverables WHERE campaign_line_id=l.id),
 fractions AS (SELECT id,CASE WHEN total>0 THEN running/total ELSE pos::numeric/cnt END hi,CASE WHEN total>0 THEN (running-weight)/total ELSE (pos-1)::numeric/cnt END lo FROM w),
 v AS (SELECT id,round(net*hi,2)-round(net*lo,2) amount,round(tax*hi,2)-round(tax*lo,2) vat FROM fractions)
 UPDATE assignment_deliverables d SET cost_before_vat=v.amount,cost_vat_percent=rate,cost_vat_exempt=c.tax=0,cost_vat_amount=v.vat,cost_after_vat=v.amount+v.vat FROM v WHERE d.id=v.id;
 WITH w AS (SELECT id,coalesce(cost_before_vat,0) weight,sum(coalesce(cost_before_vat,0)) OVER(ORDER BY id) running,sum(coalesce(cost_before_vat,0)) OVER() total,row_number() OVER(ORDER BY id) pos,count(*) OVER() cnt FROM assignment_post_schedule WHERE campaign_line_id=l.id),
 fractions AS (SELECT id,CASE WHEN total>0 THEN running/total ELSE pos::numeric/cnt END hi,CASE WHEN total>0 THEN (running-weight)/total ELSE (pos-1)::numeric/cnt END lo FROM w)
 UPDATE assignment_post_schedule d SET cost_before_vat=round(net*f.hi,2)-round(net*f.lo,2),cost_vat_percent=rate,cost_vat_amount=round(tax*f.hi,2)-round(tax*f.lo,2) FROM fractions f WHERE d.id=f.id;
 IF c.status='supplier' THEN
 IF i.id IS NULL THEN
  INSERT INTO creator_supplier_invoices(request_id,assignment_id,status,invoice_number,invoice_date,country_code,currency,supplier_name,subtotal,vat_amount,confirmed,recorded_by,revision)
  SELECT gen_random_uuid(),a.id,'received',c.supplier_number,c.supplier_date,coalesce(nullif(x.country_code,''),'EG'),c.currency,coalesce(x.legal_name,x.display_name,'Creator'),c.net,c.tax,true,auth.uid(),1 FROM influencers x WHERE x.id=c.vendor_id RETURNING * INTO i;
 ELSE
  PERFORM set_config('tw.media_posting_write',i.id::text,true);
  UPDATE creator_supplier_invoices SET status='received',invoice_number=c.supplier_number,invoice_date=c.supplier_date,currency=c.currency,subtotal=c.net,vat_amount=c.tax,confirmed=true,revision=revision+1 WHERE id=i.id;
 END IF;
 INSERT INTO tw_accounting_media_postings(source_type,source_id,company_id,cost_id,journal_id,status,snapshot)
 VALUES('supplier_invoice',i.id,c.company_id,c.id,c.journal_id,'posted',jsonb_build_object('number',c.supplier_number,'net',c.net,'tax',c.tax,'total',c.net+c.tax,'currency',c.currency))
 ON CONFLICT(source_type,source_id) DO UPDATE SET snapshot=excluded.snapshot,status='posted',version=tw_accounting_media_postings.version+1;
 END IF;
 INSERT INTO finance_override_logs(entity_type,entity_id,override_type,reason,granted_by,granted_until,metadata)
 VALUES('campaign_line',l.id,'accounting_supplier_invoice_sync',c.supporting_reference,auth.uid(),clock_timestamp(),jsonb_build_object('cost_id',c.id,'supplier_invoice_id',i.id,'old_net',a.cost_before_vat,'net',c.net,'old_vat',a.cost_vat_amount,'vat',c.tax,'payments_preserved',true));
 PERFORM set_config('tw.accounting_cost_sync',coalesce(old_scope,''),true);PERFORM set_config('tw.media_posting_write',coalesce(old_source,''),true);
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_sync_supplier_cost(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Retain the existing adjustment ledger, validation, FX, allocations and audit trail.
DO $$ DECLARE b text; needle text; BEGIN
 b:=pg_get_functiondef('tw_accounting_cost_reconcile(uuid,uuid,integer,date,text,date,numeric,numeric,text,text)'::regprocedure);
 needle:='IF EXISTS(SELECT 1 FROM tw_accounting_media_postings b WHERE b.cost_id=p_id AND coalesce(current_setting(''tw.media_posting_write'',true),'''')<>b.source_id::text) THEN RAISE EXCEPTION ''Use the linked Media supplier invoice for corrections'';END IF;';
 IF position(needle IN b)=0 THEN RAISE EXCEPTION 'Unexpected cost reconciliation guard'; END IF;
 b:=replace(b,needle,'');
 b:=replace(b,'c.status<>''internal''','c.status NOT IN(''internal'',''supplier'')');
 b:=replace(b,' RETURN j;',E' PERFORM public.tw_accounting_sync_supplier_cost(p_id);\n RETURN j;');
 IF position('PERFORM public.tw_accounting_sync_supplier_cost' IN b)=0 THEN RAISE EXCEPTION 'Missing reconciliation return'; END IF;
 EXECUTE b;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
