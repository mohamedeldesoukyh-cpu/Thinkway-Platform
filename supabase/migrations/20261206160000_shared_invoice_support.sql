BEGIN;
CREATE FUNCTION can_access_invoice_support(p_invoice uuid,p_write boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND is_internal_user() AND (
  (has_permission(CASE WHEN p_write THEN 'invoices.write' ELSE 'invoices.read' END)
   AND CASE WHEN p_write THEN can_write_invoice_line_items(p_invoice) ELSE can_read_invoice_line_items(p_invoice) END)
  OR EXISTS(SELECT 1 FROM tw_accounting_journals j WHERE j.source_invoice_id=p_invoice AND tw_accounting_attachment_access(j.id,p_write)));
$$;
REVOKE ALL ON FUNCTION can_access_invoice_support(uuid,boolean) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION can_access_invoice_support(uuid,boolean) TO authenticated;
DROP POLICY invoice_attachments_read ON invoice_tax_attachments;
DROP POLICY invoice_attachments_insert ON invoice_tax_attachments;
DROP POLICY invoice_attachments_update ON invoice_tax_attachments;
CREATE POLICY invoice_attachments_read ON invoice_tax_attachments FOR SELECT TO authenticated USING(can_access_invoice_support(invoice_id,false));
CREATE POLICY invoice_attachments_insert ON invoice_tax_attachments FOR INSERT TO authenticated WITH CHECK(uploaded_by=auth.uid() AND can_access_invoice_support(invoice_id,true));
CREATE POLICY invoice_attachments_update ON invoice_tax_attachments FOR UPDATE TO authenticated USING(can_access_invoice_support(invoice_id,true)) WITH CHECK(can_access_invoice_support(invoice_id,true));
CREATE OR REPLACE FUNCTION can_access_invoice_tax_attachment(p_path text,p_write boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM invoice_tax_attachments a WHERE a.storage_path=p_path AND a.removed_at IS NULL
 AND can_access_invoice_support(a.invoice_id,p_write) AND (NOT p_write OR a.uploaded_at IS NULL AND a.uploaded_by=auth.uid()));
$$;
NOTIFY pgrst,'reload schema';
COMMIT;
