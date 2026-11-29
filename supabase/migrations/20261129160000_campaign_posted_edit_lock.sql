BEGIN;
-- Campaign edits and source posting share one transaction lock. Accounting's
-- existing posting/unposting rules and journal writers remain authoritative.
CREATE OR REPLACE FUNCTION public.campaign_accounting_is_posted(p_campaign uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS (
  SELECT 1 FROM tw_accounting_invoice_submissions s JOIN invoices i ON i.id=s.invoice_id
  WHERE s.status='posted' AND (i.campaign_header_id=p_campaign OR EXISTS(
   SELECT 1 FROM invoice_line_items_operational x JOIN campaign_lines l ON l.id=x.campaign_line_id WHERE x.invoice_id=i.id AND l.campaign_header_id=p_campaign))
 ) OR EXISTS (
  SELECT 1 FROM tw_accounting_media_postings p JOIN creator_supplier_invoices i ON p.source_type='supplier_invoice' AND p.source_id=i.id
  JOIN campaign_influencers a ON a.id=i.assignment_id WHERE p.status='posted' AND a.campaign_header_id=p_campaign
 ) OR EXISTS (
  SELECT 1 FROM tw_accounting_cost_invoices i JOIN campaign_lines l ON l.id=i.assignment_line_id
  JOIN tw_accounting_journals j ON j.id=i.journal_id WHERE l.campaign_header_id=p_campaign AND j.status='posted' AND i.status IN ('internal','supplier')
 ) OR EXISTS (
  SELECT 1 FROM tw_accounting_media_postings p JOIN (
   SELECT 'client_credit_note' kind,id,campaign_header_id FROM client_credit_notes UNION ALL
   SELECT 'vendor_credit_note',id,campaign_header_id FROM vendor_credit_notes UNION ALL
   SELECT 'client_debit_note',id,campaign_header_id FROM client_debit_notes UNION ALL
   SELECT 'vendor_debit_note',id,campaign_header_id FROM vendor_debit_notes
  ) n ON n.kind=p.source_type AND n.id=p.source_id WHERE p.status='posted' AND n.campaign_header_id=p_campaign
 );
$$;
REVOKE ALL ON FUNCTION public.campaign_accounting_is_posted(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.campaign_accounting_edit_locked(p_campaign uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT can_access_campaign_header(p_campaign) THEN RAISE EXCEPTION 'Campaign access required'; END IF;
 RETURN campaign_accounting_is_posted(p_campaign);
END $$;
REVOKE ALL ON FUNCTION public.campaign_accounting_edit_locked(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.campaign_accounting_edit_locked(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.campaign_posted_row_campaign(p_table text,p_row jsonb) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result uuid;
BEGIN
 IF p_table='campaign_headers' THEN RETURN (p_row->>'id')::uuid; END IF;
 result:=nullif(p_row->>'campaign_header_id','')::uuid;
 IF result IS NULL AND p_row->>'campaign_line_id' IS NOT NULL THEN SELECT campaign_header_id INTO result FROM campaign_lines WHERE id=(p_row->>'campaign_line_id')::uuid; END IF;
 IF result IS NULL AND p_row->>'assignment_id' IS NOT NULL THEN SELECT campaign_header_id INTO result FROM campaign_influencers WHERE id=(p_row->>'assignment_id')::uuid; END IF;
 IF result IS NULL AND p_row->>'vendor_io_id' IS NOT NULL THEN SELECT campaign_header_id INTO result FROM vendor_ios WHERE id=(p_row->>'vendor_io_id')::uuid; END IF;
 IF result IS NULL AND p_row->>'client_io_id' IS NOT NULL THEN SELECT campaign_header_id INTO result FROM client_ios WHERE id=(p_row->>'client_io_id')::uuid; END IF;
 IF result IS NULL AND p_row->>'review_id' IS NOT NULL THEN SELECT campaign_header_id INTO result FROM campaign_client_reviews WHERE id=(p_row->>'review_id')::uuid; END IF;
 IF result IS NULL AND p_row->>'asset_id' IS NOT NULL THEN SELECT campaign_header_id INTO result FROM deliverable_assets WHERE id=(p_row->>'asset_id')::uuid; END IF;
 IF p_table='approvals' THEN
  IF p_row->>'entity_type'='campaign' THEN result:=(p_row->>'entity_id')::uuid;
  ELSIF p_row->>'entity_type'='campaign_influencer' THEN SELECT campaign_header_id INTO result FROM campaign_influencers WHERE id=(p_row->>'entity_id')::uuid;
  ELSIF p_row->>'entity_type'='deliverable' THEN SELECT campaign_header_id INTO result FROM assignment_deliverables WHERE id=(p_row->>'entity_id')::uuid;
  END IF;
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.campaign_posted_row_campaign(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.guard_posted_campaign_edit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE before_row jsonb:=CASE WHEN TG_OP<>'INSERT' THEN to_jsonb(OLD) END;
 after_row jsonb:=CASE WHEN TG_OP<>'DELETE' THEN to_jsonb(NEW) END; campaign uuid; paid numeric; payable numeric;
BEGIN
 IF TG_OP='UPDATE' AND before_row=after_row THEN RETURN NEW; END IF;
 -- Finance can still record/clear payments: only a status derived from the
 -- existing payment ledger may refresh, never creator or campaign input fields.
 IF TG_OP='UPDATE' AND TG_TABLE_NAME='campaign_influencers'
 AND (before_row-ARRAY['updated_at','vendor_payment_status','vendor_paid_at'])=(after_row-ARRAY['updated_at','vendor_payment_status','vendor_paid_at']) THEN
  SELECT coalesce(sum(original_amount),0) INTO paid FROM creator_payment_entries WHERE assignment_id=(after_row->>'id')::uuid AND status='paid' AND cleared_at IS NULL;
  SELECT round(coalesce((after_row->>'cost_before_vat')::numeric,(after_row->>'agreed_fee')::numeric,0)*(1+coalesce(t.vat,(after_row->>'cost_vat_percent')::numeric,0)/100),2) INTO payable FROM (SELECT 1) x LEFT JOIN creator_payment_terms t ON t.assignment_id=(after_row->>'id')::uuid;
  IF after_row->>'vendor_payment_status'=(CASE WHEN paid>0 AND paid>=payable THEN 'paid' WHEN paid>0 THEN 'pending' ELSE 'unpaid' END)
  AND (after_row->>'vendor_paid_at' IS NULL OR paid>=payable AND (after_row->>'vendor_paid_at')::timestamptz=now()) THEN RETURN NEW; END IF;
 END IF;
 -- Receipts/payments may refresh derived balances while the campaign is locked.
 -- Direct campaign edits never qualify for this narrow nested-trigger exception.
 IF TG_OP='UPDATE' AND pg_trigger_depth()>1 AND TG_TABLE_NAME IN ('campaign_lines','campaign_influencers','assignment_deliverables')
 AND (before_row-ARRAY['updated_at','collected_amount','billing_status','vendor_payment_status','vendor_paid_at','paid_amount','last_paid_at'])=(after_row-ARRAY['updated_at','collected_amount','billing_status','vendor_payment_status','vendor_paid_at','paid_amount','last_paid_at']) THEN RETURN NEW; END IF;
 FOR campaign IN SELECT DISTINCT x FROM unnest(ARRAY[campaign_posted_row_campaign(TG_TABLE_NAME,before_row),campaign_posted_row_campaign(TG_TABLE_NAME,after_row)]) x WHERE x IS NOT NULL ORDER BY x LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended('campaign-accounting:'||campaign::text,0));
  IF campaign_accounting_is_posted(campaign) THEN RAISE EXCEPTION 'Campaign is locked because a linked document is posted to Accounting. Unpost all linked posted documents in Post to Accounting before editing any campaign field.' USING ERRCODE='check_violation'; END IF;
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_posted_campaign_edit() FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['campaign_headers','campaign_lines','campaign_influencers','assignment_deliverables','assignment_post_schedule','client_ios','vendor_ios','client_io_assignments','client_io_billing_milestones','vendor_io_lines','campaign_publications','campaign_scripts','campaign_script_assignments','campaign_script_revisions','campaign_client_reviews','campaign_client_review_comments','campaign_client_content_decisions','deliverable_assets','deliverable_asset_versions','deliverable_comments','deliverable_publication_links','campaign_objects','approvals'] LOOP
  IF to_regclass('public.'||t) IS NOT NULL THEN
   EXECUTE format('DROP TRIGGER IF EXISTS a_campaign_posted_edit ON public.%I',t);
   EXECUTE format('CREATE TRIGGER a_campaign_posted_edit BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.guard_posted_campaign_edit()',t);
  END IF;
 END LOOP;
END $$;

-- Serialize the Media posting entry point with edits before it reads source values.
CREATE OR REPLACE FUNCTION public.lock_media_source_campaign(p_type text,p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE campaign uuid;
BEGIN
 FOR campaign IN
  SELECT DISTINCT x FROM (
   SELECT i.campaign_header_id x FROM invoices i WHERE p_type='client_invoice' AND i.id=p_id
   UNION SELECT l.campaign_header_id FROM invoice_line_items_operational i JOIN campaign_lines l ON l.id=i.campaign_line_id WHERE p_type='client_invoice' AND i.invoice_id=p_id
   UNION SELECT a.campaign_header_id FROM creator_supplier_invoices i JOIN campaign_influencers a ON a.id=i.assignment_id WHERE p_type='supplier_invoice' AND i.id=p_id
   UNION SELECT l.campaign_header_id FROM tw_accounting_cost_invoices i JOIN campaign_lines l ON l.id=i.assignment_line_id WHERE p_type='internal_cost' AND i.id=p_id
   UNION SELECT campaign_header_id FROM client_credit_notes WHERE p_type='client_credit_note' AND id=p_id
   UNION SELECT campaign_header_id FROM vendor_credit_notes WHERE p_type='vendor_credit_note' AND id=p_id
   UNION SELECT campaign_header_id FROM client_debit_notes WHERE p_type='client_debit_note' AND id=p_id
   UNION SELECT campaign_header_id FROM vendor_debit_notes WHERE p_type='vendor_debit_note' AND id=p_id
  ) campaigns WHERE x IS NOT NULL ORDER BY x
 LOOP PERFORM pg_advisory_xact_lock(hashtextextended('campaign-accounting:'||campaign::text,0)); END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.lock_media_source_campaign(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE body text; pos integer; BEGIN
 SELECT pg_get_functiondef('tw_accounting_media_post(uuid,text,uuid,text)'::regprocedure) INTO body;
 pos:=strpos(body,'BEGIN'); IF pos=0 THEN RAISE EXCEPTION 'Posting entry point changed'; END IF;
 IF strpos(body,'PERFORM lock_media_source_campaign(p_type,p_id);')=0 THEN body:=overlay(body placing E'BEGIN\n PERFORM lock_media_source_campaign(p_type,p_id);\n' from pos for 5); END IF;
 EXECUTE body;
END $$;

-- When a single supplier invoice has been unposted, an assignment correction
-- refreshes that same invoice. Its pending journal is rebuilt only on repost.
CREATE OR REPLACE FUNCTION public.sync_unposted_assignment_supplier_invoice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE target uuid; invoice_count integer;
BEGIN
 IF (OLD.cost_before_vat,OLD.cost_vat_percent,OLD.currency) IS NOT DISTINCT FROM (NEW.cost_before_vat,NEW.cost_vat_percent,NEW.currency) THEN RETURN NEW; END IF;
 SELECT count(*) INTO invoice_count FROM creator_supplier_invoices WHERE assignment_id=NEW.id;
 SELECT i.id INTO target FROM creator_supplier_invoices i JOIN tw_accounting_media_postings p ON p.source_type='supplier_invoice' AND p.source_id=i.id WHERE i.assignment_id=NEW.id AND p.status='pending';
 IF target IS NULL THEN RETURN NEW; END IF;
 IF invoice_count<>1 THEN RAISE EXCEPTION 'Multiple supplier invoices exist. Correct their amounts individually in Finance before reposting.'; END IF;
 UPDATE creator_supplier_invoices SET subtotal=NEW.cost_before_vat,vat_amount=round(NEW.cost_before_vat*NEW.cost_vat_percent/100,2),currency=NEW.currency,revision=revision+1 WHERE id=target;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sync_unposted_assignment_supplier_invoice() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS sync_unposted_supplier_invoice ON campaign_influencers;
CREATE TRIGGER sync_unposted_supplier_invoice AFTER UPDATE OF cost_before_vat,cost_vat_percent,currency ON campaign_influencers FOR EACH ROW EXECUTE FUNCTION sync_unposted_assignment_supplier_invoice();
NOTIFY pgrst,'reload schema';
COMMIT;
