BEGIN;
CREATE FUNCTION public.tw_accounting_filtered_cost_invoices(p_company uuid,p_from date DEFAULT NULL,p_to date DEFAULT NULL,p_search text DEFAULT '',p_page integer DEFAULT 0,p_status text DEFAULT 'all')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
 IF NOT coalesce((tw_module_access()->>'accounting')::boolean,false) THEN RAISE EXCEPTION 'Accounting access required' USING ERRCODE='42501'; END IF;
 IF p_page IS NULL OR p_page<0 OR p_page>100000 OR length(p_search)>120 OR p_status IS NULL OR p_status NOT IN ('all','draft','internal','supplier','reversed') OR NOT EXISTS(SELECT 1 FROM tw_accounting_companies WHERE id=p_company) THEN RAISE EXCEPTION 'Invalid cost filters'; END IF;
 WITH source AS (
  SELECT c.*,h.id campaign_id,h.name campaign_name,h.document_number campaign_number,
   cl.document_number client_code,cl.id client_id,coalesce(nullif(cl.legal_name,''),cl.name) client_name,
   CASE WHEN h.document_number ~ '^TW-[0-9]{4}-[0-9]+$' THEN 'Camp#'||substring(h.document_number from 6 for 2)||'-'||ltrim(split_part(h.document_number,'-',3),'0') ELSE h.document_number END campaign_label
  FROM tw_accounting_cost_invoices c
  LEFT JOIN campaign_lines l ON l.id=c.assignment_line_id
  LEFT JOIN campaign_headers h ON h.id=l.campaign_header_id
  LEFT JOIN clients cl ON cl.id=h.client_id
  WHERE c.company_id=p_company AND (p_status='all' OR c.status=p_status) AND (p_from IS NULL OR c.document_date>=p_from) AND (p_to IS NULL OR c.document_date<=p_to)
 ), filtered AS (
  SELECT * FROM source WHERE coalesce(p_search,'')='' OR concat_ws(' ',number,vendor_code,vendor_name,supplier_number,client_code,client_name,campaign_name,campaign_number,campaign_label) ILIKE '%'||p_search||'%'
 ), ranked AS (
  SELECT f.*,dense_rank() OVER(ORDER BY client_name NULLS LAST,client_id NULLS LAST,campaign_name NULLS LAST,campaign_id NULLS LAST) group_rank FROM filtered f
 )
 SELECT jsonb_build_object('rows',coalesce((SELECT jsonb_agg(to_jsonb(r)-'group_rank' ORDER BY group_rank,document_date DESC,id) FROM ranked r WHERE group_rank>p_page*10 AND group_rank<=(p_page+1)*10),'[]'::jsonb),
  'count',(SELECT count(*) FROM filtered),'groupCount',coalesce((SELECT max(group_rank) FROM ranked),0)) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_filtered_cost_invoices(uuid,date,date,text,integer,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.tw_accounting_filtered_cost_invoices(uuid,date,date,text,integer,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
