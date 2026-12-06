BEGIN;
-- Match the creator profile's agency setting without changing accounting IDs or posted records.
CREATE OR REPLACE FUNCTION public.tw_accounting_party_lookup(p_company uuid,p_kind text,p_search text DEFAULT '',p_selected uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
 IF NOT coalesce((tw_module_access()->>'accounting')::boolean,false) THEN RAISE EXCEPTION 'Accounting access required' USING ERRCODE='42501'; END IF;
 IF p_kind NOT IN('client','vendor') OR length(p_search)>120 OR NOT EXISTS(SELECT 1 FROM tw_accounting_companies WHERE id=p_company) THEN RAISE EXCEPTION 'Invalid directory filters'; END IF;
 WITH eligible AS MATERIALIZED (
  SELECT id FROM influencers WHERE p_kind='vendor' AND has_commercial_profile
  UNION
  SELECT ci.influencer_id FROM campaign_influencers ci JOIN campaign_lines l ON l.id=ci.campaign_line_id WHERE p_kind='vendor' AND l.status<>'cancelled'
  UNION
  SELECT i.id FROM campaign_lines l JOIN influencers i ON i.id::text=l.metadata->'influencer_assignment'->>'influencer_id' WHERE p_kind='vendor' AND l.status<>'cancelled'
  UNION
  SELECT vendor_id FROM tw_accounting_journal_lines WHERE p_kind='vendor' AND company_id=p_company AND vendor_id=p_selected
 ), directory AS (
  SELECT c.id,c.document_number shared_code,coalesce(nullif(c.legal_name,''),c.name) name,c.legal_name,NULL::text username,c.name display_name,false is_agency
  FROM clients c WHERE p_kind='client' AND (p_selected IS NULL OR c.id=p_selected)
  UNION ALL
  SELECT i.id,i.document_number,CASE WHEN m.managed THEN coalesce(nullif(btrim(i.metadata->>'agency_name'),''),'Agency name not provided') ELSE coalesce(nullif(i.legal_name,''),i.display_name,i.document_number) END,i.legal_name,
   (SELECT string_agg(DISTINCT coalesce(nullif(a.username::text,''),nullif(a.handle::text,'')),', ') FROM influencer_platform_accounts a WHERE a.influencer_id=i.id),i.display_name,m.managed
  FROM eligible e JOIN influencers i ON i.id=e.id CROSS JOIN LATERAL (SELECT CASE WHEN jsonb_typeof(i.metadata->'has_management_agency')='boolean' THEN (i.metadata->>'has_management_agency')::boolean ELSE coalesce(i.metadata->>'agency_name','')<>'' OR coalesce(i.management_agency,'')<>'' END AS managed) m WHERE p_selected IS NULL OR i.id=p_selected
 ), labeled AS (
  SELECT d.*,coalesce((SELECT min(a.code) FROM tw_accounting_accounts a WHERE a.company_id=p_company AND ((p_kind='client' AND a.client_id=d.id) OR (p_kind='vendor' AND a.vendor_id=d.id))),d.shared_code) code FROM directory d
 )
 SELECT coalesce(jsonb_agg(r),'[]') INTO result FROM (
  SELECT * FROM labeled WHERE concat_ws(' ',code,shared_code,name,username,display_name) ILIKE '%'||p_search||'%' ORDER BY name,id LIMIT 100
 ) r;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_party_lookup(uuid,text,text,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.tw_accounting_party_lookup(uuid,text,text,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
