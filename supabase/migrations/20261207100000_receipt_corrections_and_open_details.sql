BEGIN;
CREATE OR REPLACE FUNCTION public.tw_accounting_open_items(p_company uuid, p_kind text, p_party uuid, p_currency text, p_account text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_variable
DECLARE result jsonb; BEGIN
 IF NOT coalesce((tw_module_access()->>'accounting')::boolean,false) THEN RAISE EXCEPTION 'Accounting access required' USING ERRCODE='42501'; END IF;
 IF p_kind='client' THEN
 SELECT coalesce(jsonb_agg(x ORDER BY x.due NULLS LAST,x.date,x.number,x.id),'[]') INTO result FROM(
 SELECT DISTINCT i.id,i.document_number number,coalesce((SELECT activation_date FROM tw_accounting_journals WHERE id=s.journal_id),i.issue_date) date,(SELECT entry_date FROM tw_accounting_journals WHERE id=s.journal_id) "journalDate",i.due_date due,i.total::text total,tw_accounting_note_adjustment(i.id)::text adjustments,i.amount_paid::text settled,(i.total+tw_accounting_note_adjustment(i.id)-i.amount_paid)::text outstanding,trim(i.currency) currency,a.account_code account,cl.name "partyName",ch.name "campaignName",br.name "brandName",(SELECT string_agg(DISTINCT li.description, E'\n') FROM invoice_line_items li WHERE li.invoice_id=i.id) description
 FROM tw_accounting_invoice_submissions s JOIN invoices i ON i.id=s.invoice_id LEFT JOIN clients cl ON cl.id=i.client_id LEFT JOIN campaign_headers ch ON ch.id=coalesce(i.campaign_header_id,i.campaign_id) LEFT JOIN brands br ON br.id=ch.brand_id JOIN tw_accounting_journal_lines a ON a.journal_id=s.journal_id AND a.client_id=s.client_id AND a.debit>0
 WHERE s.company_id=p_company AND s.status='posted' AND i.client_id=p_party AND i.currency=p_currency AND i.status<>'void' AND i.regeneration_status::text='active' AND i.total+tw_accounting_note_adjustment(i.id)>i.amount_paid AND (p_account IS NULL OR a.account_code=p_account) AND NOT EXISTS(SELECT 1 FROM tw_accounting_journals WHERE reversal_of=s.journal_id))x;
 ELSIF p_kind='vendor' THEN
 SELECT coalesce(jsonb_agg(x ORDER BY x.due NULLS LAST,x.date,x.number,x.id),'[]') INTO result FROM(
 SELECT c.id,c.number,coalesce(c.supplier_date,(SELECT activation_date FROM tw_accounting_journals WHERE id=c.journal_id),c.document_date) date,(SELECT entry_date FROM tw_accounting_journals WHERE id=c.journal_id) "journalDate",c.due_date due,(c.net+c.tax)::text total,tw_accounting_note_adjustment(c.id)::text adjustments,coalesce(a.paid,0)::text settled,(c.net+c.tax+tw_accounting_note_adjustment(c.id)-coalesce(a.paid,0))::text outstanding,c.currency,c.payable_account account,c.status,c.supplier_invoice_not_expected
 FROM tw_accounting_cost_invoices c LEFT JOIN LATERAL(SELECT sum(l.amount) paid FROM tw_accounting_settlement_lines l JOIN tw_accounting_settlements s ON s.id=l.settlement_id WHERE l.cost_id=c.id AND s.status='posted')a ON true
 WHERE c.company_id=p_company AND c.vendor_id=p_party AND c.currency=p_currency AND c.status IN ('internal','supplier') AND c.net+c.tax+tw_accounting_note_adjustment(c.id)>coalesce(a.paid,0) AND (p_account IS NULL OR c.payable_account=p_account))x;
 ELSE RAISE EXCEPTION 'Choose client or vendor'; END IF;RETURN result;
END $function$

;

-- Include only this receipt's own settled invoices, alongside current open items.
CREATE OR REPLACE FUNCTION tw_accounting_receipt_edit_items(p_company uuid,p_source uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE s tw_accounting_settlements%ROWTYPE;result jsonb;
BEGIN
 IF NOT tw_accounting_can_manage() THEN RAISE EXCEPTION 'Accounting management and verified MFA required' USING ERRCODE='42501';END IF;
 SELECT * INTO s FROM tw_accounting_settlements WHERE id=p_source AND company_id=p_company AND kind='receipt' AND status='posted';
 IF NOT FOUND THEN RAISE EXCEPTION 'Select a posted receipt';END IF;
 WITH own AS (SELECT invoice_id,sum(amount) amount FROM tw_accounting_settlement_lines WHERE settlement_id=s.id GROUP BY invoice_id),
 current_items AS (SELECT value item FROM jsonb_array_elements(tw_accounting_open_items(p_company,'client',s.client_id,s.currency,s.control_account))),
 combined AS (
 SELECT item||jsonb_build_object('outstanding',((item->>'outstanding')::numeric+coalesce(o.amount,0))::text,'settled',((item->>'settled')::numeric-coalesce(o.amount,0))::text,'currentAllocation',coalesce(o.amount,0)::text) item
 FROM current_items LEFT JOIN own o ON o.invoice_id=(item->>'id')::uuid
 UNION ALL
 SELECT jsonb_build_object('id',i.id,'number',i.document_number,'date',i.issue_date,'due',i.due_date,'currency',trim(i.currency),'account',s.control_account,'total',i.total::text,'adjustments',tw_accounting_note_adjustment(i.id)::text,'settled',(i.amount_paid-o.amount)::text,'outstanding',(i.total+tw_accounting_note_adjustment(i.id)-i.amount_paid+o.amount)::text,'currentAllocation',o.amount::text)
 FROM own o JOIN invoices i ON i.id=o.invoice_id WHERE NOT EXISTS(SELECT 1 FROM current_items WHERE item->>'id'=i.id::text)
 ) SELECT coalesce(jsonb_agg(item ORDER BY item->>'due' NULLS LAST,item->>'date',item->>'number'),'[]') INTO result FROM combined;
 RETURN result;
END $$;

-- Original journal/payment history remains intact. Preview's entire subtransaction
-- rolls back (including table-based counters); confirmation reverses and replaces
-- atomically. No intermediate reversal can escape if validation/posting fails.
CREATE OR REPLACE FUNCTION tw_accounting_correct_receipt(p_company uuid,p_source uuid,p_id uuid,p_action text,p_date date,p_reason text,p_lines jsonb,p_expected jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s tw_accounting_settlements%ROWTYPE;existing tw_accounting_settlements%ROWTYPE;v jsonb;q jsonb;result jsonb;j uuid;payload text;
BEGIN
 IF NOT tw_accounting_can_manage() THEN RAISE EXCEPTION 'Accounting management and verified MFA required' USING ERRCODE='42501';END IF;
 IF p_action NOT IN('quote','post') OR p_id IS NULL OR p_id=p_source OR length(trim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 500 OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines)>200 THEN RAISE EXCEPTION 'Enter correction date, reason and allocations';END IF;
 -- Match normal posting's invoice-first lock order, including both old and new allocations.
 PERFORM id FROM invoices WHERE id IN(SELECT invoice_id FROM tw_accounting_settlement_lines WHERE settlement_id=p_source UNION SELECT (value->>'id')::uuid FROM jsonb_array_elements(p_lines)) ORDER BY id FOR UPDATE;
 PERFORM 1 FROM tw_accounting_companies WHERE id=p_company FOR UPDATE;
 SELECT * INTO s FROM tw_accounting_settlements WHERE id=p_source AND company_id=p_company AND kind='receipt' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Select a posted receipt';END IF;
 v:=s.request->'value'||jsonb_build_object('date',p_date,'lines',p_lines,'advanceRow',true,'correctionOf',p_source,'correctionReason',trim(p_reason));
 SELECT * INTO existing FROM tw_accounting_settlements WHERE id=p_id;
 IF FOUND THEN
  IF p_action<>'post' OR existing.company_id<>p_company OR existing.request->'value' IS DISTINCT FROM v OR existing.status<>'posted' THEN RAISE EXCEPTION 'Correction request already used with different details';END IF;
  RETURN jsonb_build_object('id',existing.id,'journal',existing.journal_id);
 END IF;
 IF s.status<>'posted' THEN RAISE EXCEPTION 'Receipt changed. Reload before correcting.' USING ERRCODE='40001';END IF;
 BEGIN
  PERFORM tw_accounting_settlement_reverse(p_source,p_company,p_date,'Receipt allocation correction: '||left(trim(p_reason),465));
  q:=tw_accounting_settlement_quote(v);
  -- Retain the original bank carrying value and exchange rate. Allocation changes
  -- affect receivables/advance/FX only, never create another cash movement.
  IF (q->>'cash')::numeric<>(s.request->'quote'->>'cash')::numeric OR (q->>'rate')::numeric<>s.exchange_rate THEN RAISE EXCEPTION 'Correction-date exchange rate differs from the receipt. Choose a date with the original rate or use a reviewed reversal.';END IF;
  IF p_action='quote' THEN
   RAISE EXCEPTION USING ERRCODE='PT001',MESSAGE=q::text;
  END IF;
  IF p_expected IS NULL OR q IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Invoice balances changed. Preview the correction again.' USING ERRCODE='40001';END IF;
  j:=tw_accounting_post_with_aux('settlement',v,'{}',p_id,q);
  result:=jsonb_build_object('id',p_id,'journal',j);
 EXCEPTION WHEN SQLSTATE 'PT001' THEN
  GET STACKED DIAGNOSTICS payload=MESSAGE_TEXT;
  result:=payload::jsonb;
 END;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION tw_accounting_receipt_edit_items(uuid,uuid),tw_accounting_correct_receipt(uuid,uuid,uuid,text,date,text,jsonb,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION tw_accounting_receipt_edit_items(uuid,uuid),tw_accounting_correct_receipt(uuid,uuid,uuid,text,date,text,jsonb,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
