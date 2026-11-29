BEGIN;
-- Lock the assignments actually covered by a posted document, even for a
-- fractional invoice. Shared campaign settings remain protected.
CREATE OR REPLACE FUNCTION public.assignment_accounting_is_posted(p_line uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS (
  SELECT 1 FROM tw_accounting_invoice_submissions s JOIN invoices i ON i.id=s.invoice_id WHERE s.status='posted' AND i.status::text<>'void'
  AND s.invoice_id IN (
   SELECT invoice_id FROM invoice_line_items_operational WHERE campaign_line_id=p_line
   UNION SELECT invoice_id FROM invoice_lines WHERE campaign_line_id=p_line
   UNION SELECT invoice_id FROM campaign_lines WHERE id=p_line
  )
 ) OR EXISTS (
  SELECT 1 FROM tw_accounting_media_postings p JOIN creator_supplier_invoices i ON p.source_type='supplier_invoice' AND p.source_id=i.id
  JOIN campaign_influencers a ON a.id=i.assignment_id WHERE p.status='posted' AND a.campaign_line_id=p_line
 ) OR EXISTS (
  SELECT 1 FROM tw_accounting_cost_invoices i JOIN tw_accounting_journals j ON j.id=i.journal_id
  WHERE i.assignment_line_id=p_line AND j.status='posted' AND i.status IN ('internal','supplier')
 );
$$;
REVOKE ALL ON FUNCTION public.assignment_accounting_is_posted(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.assignment_accounting_locks(p_lines uuid[])
RETURNS TABLE(line_id uuid,posted boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT id,assignment_accounting_is_posted(id) FROM campaign_lines
 WHERE id=ANY(p_lines) AND auth.uid() IS NOT NULL AND can_access_campaign_header(campaign_header_id);
$$;
REVOKE ALL ON FUNCTION public.assignment_accounting_locks(uuid[]) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.assignment_accounting_locks(uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.campaign_posted_row_line(p_table text,p_row jsonb) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result uuid;
BEGIN
 IF p_table='campaign_lines' THEN RETURN (p_row->>'id')::uuid; END IF;
 result:=nullif(p_row->>'campaign_line_id','')::uuid;
 IF result IS NULL AND p_row->>'assignment_id' IS NOT NULL THEN SELECT campaign_line_id INTO result FROM campaign_influencers WHERE id=(p_row->>'assignment_id')::uuid; END IF;
 IF result IS NULL AND p_row->>'assignment_deliverable_id' IS NOT NULL THEN SELECT campaign_line_id INTO result FROM assignment_deliverables WHERE id=(p_row->>'assignment_deliverable_id')::uuid; END IF;
 IF result IS NULL AND p_row->>'asset_id' IS NOT NULL THEN SELECT d.campaign_line_id INTO result FROM deliverable_assets a JOIN assignment_deliverables d ON d.id=a.assignment_deliverable_id WHERE a.id=(p_row->>'asset_id')::uuid; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.campaign_posted_row_line(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;

DO $$ DECLARE body text; old_check text; new_check text; BEGIN
 SELECT pg_get_functiondef('guard_posted_campaign_edit()'::regprocedure) INTO body;
 old_check:='IF campaign_accounting_is_posted(campaign) THEN';
 new_check:=$patch$IF (
   CASE WHEN campaign_posted_row_line(TG_TABLE_NAME,before_row) IS NOT NULL OR campaign_posted_row_line(TG_TABLE_NAME,after_row) IS NOT NULL
   THEN coalesce(assignment_accounting_is_posted(campaign_posted_row_line(TG_TABLE_NAME,before_row)),false)
     OR coalesce(assignment_accounting_is_posted(campaign_posted_row_line(TG_TABLE_NAME,after_row)),false)
   ELSE campaign_accounting_is_posted(campaign) END
  ) THEN$patch$;
 IF strpos(body,old_check)=0 THEN RAISE EXCEPTION 'Campaign guard changed'; END IF;
 body:=replace(body,old_check,new_check);
 body:=replace(body,'Campaign is locked because a linked document is posted to Accounting. Unpost all linked posted documents in Post to Accounting before editing any campaign field.',
 'This assignment or shared campaign setting is locked by a posted Accounting document. Unpost its campaign documents before editing. Unposted assignments remain editable.');
 -- These fields are calculated by the PO trigger when an unlocked line changes.
 body:=replace(body,'-- Finance can still record/clear payments:', $patch$
 IF TG_OP='UPDATE' AND TG_TABLE_NAME='campaign_headers' AND pg_trigger_depth()>1
 AND (before_row-ARRAY['updated_at','po_consumed_amount','po_remaining_amount','po_remaining_percent','po_amount_campaign_currency','po_exchange_rate','fx_snapshot_at','po_status'])=
     (after_row-ARRAY['updated_at','po_consumed_amount','po_remaining_amount','po_remaining_percent','po_amount_campaign_currency','po_exchange_rate','fx_snapshot_at','po_status']) THEN RETURN NEW; END IF;
 -- Finance can still record/clear payments:$patch$);
 EXECUTE body;
END $$;
DO $$ DECLARE body text; BEGIN
 SELECT pg_get_functiondef('guard_posted_campaign_edit()'::regprocedure) INTO body;
 body:=replace(body,'IF TG_OP=''UPDATE'' AND before_row=after_row THEN', $patch$
 -- Generated columns are unavailable in NEW in a BEFORE trigger. Compare only
 -- stored inputs, otherwise automatic PO updates appear to edit the campaign.
 before_row:=before_row-ARRAY(SELECT attname::text FROM pg_attribute WHERE attrelid=TG_RELID AND attgenerated<>'');
 after_row:=after_row-ARRAY(SELECT attname::text FROM pg_attribute WHERE attrelid=TG_RELID AND attgenerated<>'');
 IF TG_OP='UPDATE' AND before_row=after_row THEN$patch$);
 EXECUTE body;
END $$;

NOTIFY pgrst,'reload schema';
COMMIT;
