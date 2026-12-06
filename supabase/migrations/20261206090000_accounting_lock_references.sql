BEGIN;
-- Read-only references mirror the existing posting lock; no lock rules change.
CREATE OR REPLACE FUNCTION public.campaign_accounting_lock_documents(p_campaign uuid,p_lines uuid[] DEFAULT NULL)
RETURNS TABLE(source_type text,source_id uuid,number text,journal_id uuid,voucher_number text,company_id uuid,year_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT can_access_campaign_header(p_campaign) THEN RAISE EXCEPTION 'Campaign access required'; END IF;
 IF p_lines IS NOT NULL AND EXISTS(SELECT 1 FROM unnest(p_lines) x WHERE NOT EXISTS(SELECT 1 FROM campaign_lines l WHERE l.id=x AND l.campaign_header_id=p_campaign)) THEN RAISE EXCEPTION 'Assignment campaign mismatch'; END IF;
 RETURN QUERY
 WITH links AS (
  SELECT x.invoice_id,x.campaign_line_id FROM invoice_line_items_operational x
  UNION SELECT x.invoice_id,x.campaign_line_id FROM invoice_lines x
  UNION SELECT l.invoice_id,l.id FROM campaign_lines l WHERE l.invoice_id IS NOT NULL
 ), docs AS (
  SELECT 'client_invoice'::text kind,i.id,i.document_number::text num,s.journal_id jid
  FROM invoices i JOIN tw_accounting_invoice_submissions s ON s.invoice_id=i.id
  WHERE s.status='posted' AND i.status::text<>'void' AND (
   (p_lines IS NULL AND i.campaign_header_id=p_campaign) OR EXISTS(
    SELECT 1 FROM links x JOIN campaign_lines l ON l.id=x.campaign_line_id
    WHERE x.invoice_id=i.id AND l.campaign_header_id=p_campaign AND (p_lines IS NULL OR l.id=ANY(p_lines))))
  UNION
  SELECT 'internal_cost',i.id,i.number::text,i.journal_id FROM tw_accounting_cost_invoices i
  JOIN campaign_lines l ON l.id=i.assignment_line_id JOIN tw_accounting_journals j ON j.id=i.journal_id
  WHERE l.campaign_header_id=p_campaign AND (p_lines IS NULL OR l.id=ANY(p_lines)) AND i.status IN ('internal','supplier') AND j.status='posted'
  UNION
  SELECT 'supplier_invoice',i.id,i.invoice_number::text,p.journal_id FROM tw_accounting_media_postings p
  JOIN creator_supplier_invoices i ON p.source_type='supplier_invoice' AND p.source_id=i.id
  JOIN campaign_influencers a ON a.id=i.assignment_id
  WHERE p.status='posted' AND a.campaign_header_id=p_campaign AND (p_lines IS NULL OR a.campaign_line_id=ANY(p_lines))
  UNION
  SELECT n.kind,n.id,n.num,p.journal_id FROM tw_accounting_media_postings p JOIN (
   SELECT 'client_credit_note'::text kind,id,document_number::text num,campaign_header_id FROM client_credit_notes
   UNION ALL SELECT 'vendor_credit_note',id,document_number::text,campaign_header_id FROM vendor_credit_notes
   UNION ALL SELECT 'client_debit_note',id,document_number::text,campaign_header_id FROM client_debit_notes
   UNION ALL SELECT 'vendor_debit_note',id,document_number::text,campaign_header_id FROM vendor_debit_notes
  ) n ON n.kind=p.source_type AND n.id=p.source_id WHERE p_lines IS NULL AND p.status='posted' AND n.campaign_header_id=p_campaign
 )
 SELECT d.kind,d.id,d.num,j.id,j.voucher_number::text,j.company_id,y.id
 FROM docs d JOIN tw_accounting_journals j ON j.id=d.jid
 LEFT JOIN tw_accounting_years y ON y.company_id=j.company_id AND j.entry_date BETWEEN y.start_date AND y.end_date
 ORDER BY d.kind,d.num;
END $$;
REVOKE ALL ON FUNCTION public.campaign_accounting_lock_documents(uuid,uuid[]) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.campaign_accounting_lock_documents(uuid,uuid[]) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
