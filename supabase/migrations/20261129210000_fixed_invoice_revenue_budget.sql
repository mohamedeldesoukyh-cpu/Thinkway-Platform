BEGIN;
CREATE FUNCTION public.assignment_pending_invoice_budget(p_line uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH linked AS (
  SELECT DISTINCT i.id FROM invoices i WHERE i.status::text<>'void' AND i.id IN (
   SELECT invoice_id FROM invoice_line_items_operational WHERE campaign_line_id=p_line
   UNION SELECT invoice_id FROM campaign_lines WHERE id=p_line
   UNION SELECT invoice_id FROM invoice_lines WHERE campaign_line_id=p_line
  )
 ) SELECT EXISTS(SELECT 1 FROM linked)
 AND NOT assignment_accounting_is_posted(p_line)
 AND NOT EXISTS(SELECT 1 FROM linked WHERE NOT tw_accounting_invoice_correction_allowed(id));
$$;
REVOKE ALL ON FUNCTION assignment_pending_invoice_budget(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.assignment_invoice_budget_options(p_lines uuid[]) RETURNS TABLE(line_id uuid,editable boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT id,assignment_pending_invoice_budget(id) FROM campaign_lines WHERE id=ANY(p_lines) AND auth.uid() IS NOT NULL AND can_access_campaign_header(campaign_header_id);
$$;
REVOKE ALL ON FUNCTION assignment_invoice_budget_options(uuid[]) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION assignment_invoice_budget_options(uuid[]) TO authenticated;

-- The posted-source guard remains authoritative. After unpost, assignment
-- revenue can change without altering issued invoice snapshots.
DO $$ DECLARE body text; needle text; BEGIN
 SELECT pg_get_functiondef('guard_assignment_document_commercials()'::regprocedure) INTO body;
 needle:='IF client_changed AND locks.client_locked THEN';
 IF strpos(body,needle)=0 THEN RAISE EXCEPTION 'Assignment commercial guard changed'; END IF;
 EXECUTE replace(body,needle,'IF client_changed AND locks.client_locked AND NOT assignment_pending_invoice_budget(line_id) THEN');
 SELECT pg_get_functiondef('enforce_campaign_line_billing_lock()'::regprocedure) INTO body;
 body:=replace(body,'AND NOT v_override_active THEN','AND NOT v_override_active AND NOT assignment_pending_invoice_budget(OLD.id) THEN');
 EXECUTE body;
END $$;

CREATE FUNCTION public.media_revise_assignment_revenue(p_line uuid,p_expected numeric,p_revenue numeric) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE l campaign_lines%ROWTYPE; d assignment_deliverables%ROWTYPE; p assignment_post_schedule%ROWTYPE;
 total_before numeric; allocated numeric:=0; next_amount numeric; n integer; idx integer:=0; post_total numeric; post_alloc numeric; post_idx integer; post_count integer; post_amount numeric;
BEGIN
 SELECT * INTO l FROM campaign_lines WHERE id=p_line;
 IF auth.uid() IS NULL OR NOT can_access_campaign_header(l.campaign_header_id) OR NOT has_permission('finance.regenerate') OR coalesce(auth.jwt()->>'aal','')<>'aal2' THEN RAISE EXCEPTION 'Finance correction permission and verified MFA required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('campaign-accounting:'||l.campaign_header_id::text,0));
 SELECT * INTO l FROM campaign_lines WHERE id=p_line FOR UPDATE;
 IF NOT assignment_pending_invoice_budget(p_line) THEN RAISE EXCEPTION 'Unpost all invoices covering this assignment before revising its revenue budget.'; END IF;
 IF l.revenue_before_vat IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Assignment changed. Reload before saving.' USING ERRCODE='40001'; END IF;
 IF p_revenue IS NULL OR p_revenue<0 OR p_revenue>999999999999 OR p_revenue<>round(p_revenue,2) THEN RAISE EXCEPTION 'Enter a valid non-negative revenue amount with at most two decimals.'; END IF;
 -- Currency, VAT, invoice lines and recorded receipts are deliberately untouched.
 IF p_revenue+coalesce(l.usage_rights_amount,0)+round((p_revenue+coalesce(l.usage_rights_amount,0))*coalesce(l.agency_fee_percent,0)/100,2)
 < coalesce((SELECT sum(x.revenue_before_vat) FROM invoice_line_items_operational x JOIN invoices i ON i.id=x.invoice_id WHERE x.campaign_line_id=p_line AND i.status::text<>'void'),0) THEN
  RAISE EXCEPTION 'Revenue cannot be below the amount already invoiced. Cancel an unpaid invoice or use the invoice correction workflow first.';
 END IF;
 SELECT count(*),sum(revenue_before_vat) INTO n,total_before FROM assignment_deliverables WHERE campaign_line_id=p_line;
 FOR d IN SELECT * FROM assignment_deliverables WHERE campaign_line_id=p_line ORDER BY sort_order,id FOR UPDATE LOOP
  idx:=idx+1;
  next_amount:=CASE WHEN idx=n THEN p_revenue-allocated WHEN total_before>0 THEN round(p_revenue*d.revenue_before_vat/total_before,2) ELSE round(p_revenue/n,2) END;
  allocated:=allocated+next_amount;
  IF next_amount<d.invoiced_amount THEN RAISE EXCEPTION 'A deliverable would fall below its issued amount. Revise that invoice first.'; END IF;
  SELECT count(*),sum(revenue_before_vat) INTO post_count,post_total FROM assignment_post_schedule WHERE assignment_deliverable_id=d.id;
  post_alloc:=0;post_idx:=0;
  FOR p IN SELECT * FROM assignment_post_schedule WHERE assignment_deliverable_id=d.id ORDER BY sequence_number,id FOR UPDATE LOOP
   post_idx:=post_idx+1;
   post_amount:=CASE WHEN post_idx=post_count THEN next_amount-post_alloc WHEN post_total>0 THEN round(next_amount*p.revenue_before_vat/post_total,2) ELSE round(next_amount/post_count,2) END;
   post_alloc:=post_alloc+post_amount;
   IF post_amount<p.invoiced_amount THEN RAISE EXCEPTION 'A post would fall below its issued amount. Revise that invoice first.'; END IF;
   UPDATE assignment_post_schedule SET revenue_before_vat=post_amount,billable_amount=post_amount,remaining_amount=greatest(0,post_amount-invoiced_amount),billing_status=CASE WHEN invoiced_amount=0 THEN 'ready_to_invoice' WHEN invoiced_amount<post_amount THEN 'partially_invoiced' ELSE 'invoiced' END WHERE id=p.id;
  END LOOP;
  UPDATE assignment_deliverables SET revenue_before_vat=next_amount,billing_status=(CASE WHEN invoiced_amount=0 THEN 'ready_to_invoice' WHEN invoiced_amount<next_amount THEN 'partially_invoiced' ELSE 'invoiced' END)::assignment_deliverable_billing_status WHERE id=d.id;
 END LOOP;
 UPDATE campaign_lines SET revenue_before_vat=p_revenue,billing_status='partially_invoiced',operational_status='partially_invoiced' WHERE id=p_line;
END $$;
REVOKE ALL ON FUNCTION media_revise_assignment_revenue(uuid,numeric,numeric) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION media_revise_assignment_revenue(uuid,numeric,numeric) TO authenticated;

-- A cancelled original remains posted as audit history after its reversal,
-- but must not keep the campaign header locked.
DO $$ DECLARE body text; BEGIN
 SELECT pg_get_functiondef('campaign_accounting_is_posted(uuid)'::regprocedure) INTO body;
 EXECUTE replace(body,'WHERE s.status=''posted'' AND (','WHERE s.status=''posted'' AND i.status::text<>''void'' AND (');
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
