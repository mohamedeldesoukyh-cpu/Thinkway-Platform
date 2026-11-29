BEGIN;
CREATE OR REPLACE FUNCTION public.media_source_campaigns(p_type text,p_id uuid) RETURNS TABLE(campaign_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT DISTINCT x FROM (
 SELECT campaign_header_id x FROM invoices WHERE p_type='client_invoice' AND id=p_id
 UNION SELECT l.campaign_header_id FROM invoice_line_items_operational i JOIN campaign_lines l ON l.id=i.campaign_line_id WHERE p_type='client_invoice' AND i.invoice_id=p_id
 UNION SELECT a.campaign_header_id FROM creator_supplier_invoices i JOIN campaign_influencers a ON a.id=i.assignment_id WHERE p_type='supplier_invoice' AND i.id=p_id
 UNION SELECT l.campaign_header_id FROM tw_accounting_cost_invoices i JOIN campaign_lines l ON l.id=i.assignment_line_id WHERE p_type='internal_cost' AND i.id=p_id
 UNION SELECT campaign_header_id FROM client_credit_notes WHERE p_type='client_credit_note' AND id=p_id
 UNION SELECT campaign_header_id FROM vendor_credit_notes WHERE p_type='vendor_credit_note' AND id=p_id
 UNION SELECT campaign_header_id FROM client_debit_notes WHERE p_type='client_debit_note' AND id=p_id
 UNION SELECT campaign_header_id FROM vendor_debit_notes WHERE p_type='vendor_debit_note' AND id=p_id
 ) c WHERE x IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.media_source_campaigns(text,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.media_campaign_documents(p_campaigns uuid[]) RETURNS TABLE(company_id uuid,source_type text,source_id uuid,version integer,status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT d.* FROM (
 SELECT s.company_id,'client_invoice'::text,s.invoice_id,s.version,s.status FROM tw_accounting_invoice_submissions s WHERE s.status IN ('posted','pending')
 UNION ALL SELECT p.company_id,p.source_type,p.source_id,p.version,p.status FROM tw_accounting_media_postings p
 UNION ALL SELECT i.company_id,'internal_cost',i.id,i.version,CASE WHEN j.status='posted' THEN 'posted' ELSE 'pending' END FROM tw_accounting_cost_invoices i JOIN tw_accounting_journals j ON j.id=i.journal_id WHERE j.status IN ('posted','pending') AND NOT EXISTS(SELECT 1 FROM tw_accounting_media_postings p WHERE p.cost_id=i.id)
 ) d(company_id,source_type,source_id,version,status)
 WHERE EXISTS(SELECT 1 FROM media_source_campaigns(d.source_type,d.source_id) c WHERE c.campaign_id=ANY(p_campaigns))
$$;
REVOKE ALL ON FUNCTION public.media_campaign_documents(uuid[]) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.media_unpost_campaign(p_company uuid,p_type text,p_id uuid,p_version integer,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE campaigns uuid[]; campaign uuid; doc record; source jsonb; changed jsonb:='[]';
BEGIN
 IF NOT tw_accounting_can_manage() OR NOT (is_admin() OR has_permission('finance.write') OR has_permission('finance.override')) THEN RAISE EXCEPTION 'Accounting management and verified MFA required' USING ERRCODE='42501'; END IF;
 source:=tw_accounting_media_source(p_company,p_type,p_id);
 IF length(trim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'Enter an unposting reason'; END IF;
 SELECT array_agg(campaign_id ORDER BY campaign_id) INTO campaigns FROM media_source_campaigns(p_type,p_id);
 FOREACH campaign IN ARRAY coalesce(campaigns,'{}'::uuid[]) LOOP
  IF NOT can_access_campaign_header(campaign) THEN RAISE EXCEPTION 'Campaign access required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('campaign-accounting:'||campaign::text,0));
 END LOOP;
 source:=tw_accounting_media_source(p_company,p_type,p_id);
 IF source->>'status'='pending' AND (source->>'version')::integer=p_version+1 THEN RETURN jsonb_build_object('documents','[]'::jsonb); END IF;
 IF source->>'status'<>'posted' OR (source->>'version')::integer IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'Document changed. Browse again before unposting.' USING ERRCODE='40001'; END IF;
 IF cardinality(campaigns) IS NULL THEN
  PERFORM tw_accounting_media_unpost(p_company,p_type,p_id,p_version,p_reason);
  RETURN jsonb_build_object('documents',jsonb_build_array(jsonb_build_object('id',p_id,'type',p_type)));
 END IF;
 IF EXISTS(SELECT 1 FROM media_campaign_documents(campaigns) WHERE status='posted' AND company_id<>p_company) THEN RAISE EXCEPTION 'Campaign has posted documents in another accounting company. Review them before unposting.'; END IF;
 -- Remove notes and cost clearings before their source revenue accruals.
 FOR doc IN SELECT * FROM media_campaign_documents(campaigns) WHERE company_id=p_company AND status='posted'
 ORDER BY CASE WHEN source_type LIKE '%note' THEN 0 WHEN source_type IN ('supplier_invoice','internal_cost') THEN 1 ELSE 2 END,source_id
 LOOP
  PERFORM tw_accounting_media_unpost(doc.company_id,doc.source_type,doc.source_id,doc.version,p_reason);
  changed:=changed||jsonb_build_array(jsonb_build_object('id',doc.source_id,'type',doc.source_type));
 END LOOP;
 -- Include assignment corrections made before campaign locking was introduced.
 -- Only source invoices change here: pending JV lines remain untouched until repost.
 FOR doc IN SELECT i.id,i.assignment_id,a.cost_before_vat,a.cost_vat_percent,a.currency
  FROM media_campaign_documents(campaigns) d JOIN creator_supplier_invoices i ON d.source_type='supplier_invoice' AND i.id=d.source_id
  JOIN campaign_influencers a ON a.id=i.assignment_id
  WHERE d.company_id=p_company AND d.status='pending'
  AND (i.subtotal,i.vat_amount,i.currency) IS DISTINCT FROM (a.cost_before_vat,round(a.cost_before_vat*a.cost_vat_percent/100,2),a.currency)
 LOOP
  IF (SELECT count(*) FROM creator_supplier_invoices WHERE assignment_id=doc.assignment_id)<>1 THEN RAISE EXCEPTION 'Multiple supplier invoices exist for an edited assignment. Review their amounts in Finance before unposting the campaign.'; END IF;
  UPDATE creator_supplier_invoices SET subtotal=doc.cost_before_vat,vat_amount=round(doc.cost_before_vat*doc.cost_vat_percent/100,2),currency=doc.currency,revision=revision+1 WHERE id=doc.id;
 END LOOP;
 RETURN jsonb_build_object('documents',changed);
END $$;
REVOKE ALL ON FUNCTION public.media_unpost_campaign(uuid,text,uuid,integer,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.media_unpost_campaign(uuid,text,uuid,integer,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
