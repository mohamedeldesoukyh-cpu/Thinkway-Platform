BEGIN;
-- Read-only report metadata; preserve the posted journal and original narration.
DO $patch$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('public.tw_accounting_statement_filtered(uuid,date,date,text,text,uuid,text,integer,uuid,jsonb)'::regprocedure) INTO definition;
 IF position('entered_description' IN definition)=0 THEN
  IF position('l.client_code,l.vendor_code,l.foreign_debit' IN definition)=0 OR position('reference,description,transaction_type' IN definition)=0 THEN
   RAISE EXCEPTION 'Unexpected statement function definition';
  END IF;
  definition:=replace(definition,'l.client_code,l.vendor_code,l.foreign_debit',
   'CASE WHEN st.id IS NOT NULL THEN coalesce(st.request->''value''->>''reference'''||
   ',l.description) WHEN pay.id IS NOT NULL THEN coalesce(pay.notes,l.description) ELSE l.description END entered_description,'||
   '(SELECT coalesce(nullif(legal_name,''''),display_name) FROM influencers WHERE id=coalesce(st.vendor_id,l.vendor_id)) creator,'||
   'l.client_code,l.vendor_code,l.foreign_debit');
  definition:=replace(definition,'reference,description,transaction_type','reference,description,entered_description,creator,transaction_type');
 END IF;
 IF position('statement_payment_campaign' IN definition)=0 THEN
  IF position('coalesce(ch.name,cmp.name) campaign' IN definition)=0 THEN RAISE EXCEPTION 'Unexpected statement campaign definition'; END IF;
  definition:=replace(definition,'coalesce(ch.name,cmp.name) campaign',$campaign$
   coalesce(ch.name,cmp.name,(
    SELECT string_agg(DISTINCT coalesce(sh.name,sc.name),' / ' ORDER BY coalesce(sh.name,sc.name))
    FROM tw_accounting_settlement_lines statement_payment_campaign
    LEFT JOIN invoices si ON si.id=statement_payment_campaign.invoice_id
    LEFT JOIN tw_accounting_cost_invoices cost ON cost.id=statement_payment_campaign.cost_id
    LEFT JOIN campaign_lines assignment ON assignment.id=cost.assignment_line_id
    LEFT JOIN campaign_headers sh ON sh.id=coalesce(si.campaign_header_id,assignment.campaign_header_id)
    LEFT JOIN campaigns sc ON sc.id=si.campaign_id
    WHERE statement_payment_campaign.settlement_id=st.id
   )) campaign
  $campaign$);
 END IF;
 EXECUTE definition;
END $patch$;
NOTIFY pgrst,'reload schema';
COMMIT;
