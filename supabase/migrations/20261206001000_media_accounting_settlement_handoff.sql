BEGIN;

-- Resolve identifiers under Accounting permissions. Never trust a party, amount,
-- company or allocation supplied by the Media URL.
CREATE FUNCTION public.tw_accounting_media_source(p_company uuid,p_kind text,p_assignment uuid DEFAULT NULL,p_invoice uuid DEFAULT NULL,p_client uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_variable
DECLARE a campaign_influencers%ROWTYPE; i invoices%ROWTYPE; c tw_accounting_cost_invoices%ROWTYPE;
 party uuid; label text; currency text; control text; ids jsonb; campaign text;
BEGIN
 IF NOT tw_accounting_can_manage() THEN RAISE EXCEPTION 'Accounting management and verified MFA required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_companies WHERE id=p_company) THEN RAISE EXCEPTION 'Choose an Accounting company'; END IF;
 IF p_kind='payment' THEN
  SELECT * INTO a FROM campaign_influencers WHERE id=p_assignment;
  IF NOT FOUND THEN RAISE EXCEPTION 'Creator assignment not found. Return to Media and refresh.'; END IF;
  SELECT * INTO c FROM tw_accounting_cost_invoices WHERE company_id=p_company AND assignment_line_id=a.campaign_line_id AND vendor_id=a.influencer_id AND status IN('internal','supplier') ORDER BY document_date,id LIMIT 1;
  IF NOT FOUND THEN
   party:=a.influencer_id;currency:=trim(a.currency);SELECT coalesce(legal_name,display_name,document_number) INTO label FROM influencers WHERE id=party;
  ELSE party:=c.vendor_id;label:=c.vendor_name;currency:=c.currency;control:=c.payable_account; END IF;
  SELECT jsonb_agg(id) INTO ids FROM tw_accounting_cost_invoices WHERE company_id=p_company AND assignment_line_id=a.campaign_line_id AND vendor_id=party AND status IN('internal','supplier') AND tw_accounting_cost_invoices.currency=currency AND payable_account=control;
  SELECT name INTO campaign FROM campaign_headers WHERE id=a.campaign_header_id;
 ELSIF p_kind='receipt' THEN
  IF p_invoice IS NOT NULL THEN
   SELECT * INTO i FROM invoices WHERE id=p_invoice;
   IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found. Return to Collections and refresh.'; END IF;
   party:=i.client_id;currency:=i.currency;
   -- The open-items function enforces posted invoice, company and account scope.
   SELECT x->>'account' INTO control FROM jsonb_array_elements(tw_accounting_open_items(p_company,'client',party,currency,NULL)) x WHERE x->>'id'=i.id::text;
   IF control IS NULL THEN RAISE EXCEPTION 'This invoice is not open in this Accounting company. Check that it is posted and still has an outstanding balance.'; END IF;
   ids:=jsonb_build_array(i.id);
  ELSE
   party:=p_client;
   SELECT base_currency INTO currency FROM tw_accounting_companies WHERE id=p_company;
   ids:='[]'::jsonb;
  END IF;
  SELECT name INTO label FROM clients WHERE id=party;
  IF label IS NULL THEN RAISE EXCEPTION 'Choose a client before preparing the receipt'; END IF;
 ELSE RAISE EXCEPTION 'Choose payment or receipt'; END IF;
 RETURN jsonb_build_object('assignment',p_assignment,'party',party,'partyLabel',label,'currency',currency,'control',control,'documents',coalesce(ids,'[]'::jsonb),'reference',coalesce(campaign,''),'sourceLabel',CASE WHEN p_kind='payment' THEN label||' · '||coalesce(campaign,'Campaign') ELSE label||CASE WHEN p_invoice IS NOT NULL THEN ' · '||i.document_number ELSE ' · Advance receipt' END END);
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_media_source(uuid,text,uuid,uuid,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.tw_accounting_media_source(uuid,text,uuid,uuid,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
