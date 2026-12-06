BEGIN;
CREATE FUNCTION tw_accounting_native_prebilling_queue(p_company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce((tw_module_access()->>'accounting')::boolean,false) THEN RAISE EXCEPTION 'Accounting access required' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',b.id,'campaign',h.name,'assignment',a.document_number,'name',a.name,'account',ac.name,
 'currency',j.transaction_currency,'original',b.current_native::text,'adjustments','0','total',b.current_native::text,
 'achieved',(b.current_native*tw_accounting_assignment_achievement(a.id))::text,'recognized',r.recognized::text,'remaining',(b.current_native-r.recognized)::text,
 'available',greatest(0,b.current_native*tw_accounting_assignment_achievement(a.id)-r.recognized)::text,'pending',j.status<>'posted',
 'journal',j.id,'number',j.voucher_number,'date',j.entry_date,'year',y.id,
 'sources',jsonb_build_array(jsonb_build_object('journal',j.id,'number',j.voucher_number,'year',y.id,'invoice',i.id,'invoiceNumber',i.document_number,'pending',j.status<>'posted')),
 'movements',coalesce((SELECT jsonb_agg(jsonb_build_object('journal',mj.id,'number',mj.voucher_number,'date',mj.entry_date,'year',my.id,'kind',m.kind,'amount',m.foreign_amount::text,'status',mj.status) ORDER BY m.created_at,m.id)
 FROM tw_accounting_invoice_basis_movements m JOIN tw_accounting_journals mj ON mj.id=m.journal_id LEFT JOIN tw_accounting_years my ON my.company_id=mj.company_id AND mj.entry_date BETWEEN my.start_date AND my.end_date WHERE m.basis_line_id=b.id),'[]')) ORDER BY h.name,a.document_number),'[]') INTO result
 FROM tw_accounting_invoice_basis_lines b JOIN tw_accounting_invoice_bases src ON src.journal_id=b.journal_id JOIN tw_accounting_journals j ON j.id=b.journal_id
 JOIN invoices i ON i.id=src.invoice_id JOIN campaign_lines a ON a.id=b.assignment_id JOIN campaign_headers h ON h.id=a.campaign_header_id
 JOIN tw_accounting_accounts ac ON ac.company_id=src.company_id AND ac.code=b.revenue_account
 LEFT JOIN tw_accounting_years y ON y.company_id=j.company_id AND j.entry_date BETWEEN y.start_date AND y.end_date
 CROSS JOIN LATERAL (SELECT coalesce(sum(m.foreign_amount),0) recognized FROM tw_accounting_invoice_basis_movements m WHERE m.basis_line_id=b.id AND m.kind='recognition') r
 WHERE src.company_id=p_company AND b.deferred;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION tw_accounting_native_prebilling_queue(uuid) FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE b text;BEGIN
 b:=pg_get_functiondef('tw_accounting_prebilling_queue(uuid)'::regprocedure);
 EXECUTE replace(b,'tw_accounting_prebilling_queue(', 'tw_accounting_prebilling_queue_legacy(');
 EXECUTE $s$CREATE OR REPLACE FUNCTION tw_accounting_prebilling_queue(p_company uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $f$
 SELECT tw_accounting_prebilling_queue_legacy(p_company)||tw_accounting_native_prebilling_queue(p_company);
 $f$ $s$;
 b:=pg_get_functiondef('tw_accounting_recognize_prebilling(uuid,uuid,numeric,date,uuid,numeric,numeric,numeric)'::regprocedure);
 b:=replace(b,'BEGIN', $s$BEGIN
 IF EXISTS(SELECT 1 FROM tw_accounting_invoice_basis_lines l JOIN tw_accounting_invoice_bases b ON b.journal_id=l.journal_id WHERE l.id=p_id AND b.company_id=p_company) THEN
  PERFORM 1 FROM tw_accounting_companies WHERE id=p_company FOR UPDATE;
  RETURN tw_accounting_native_achievement(p_id,p_amount,p_date,p_request,p_expected_total,p_expected_recognized,p_expected_achieved,false);
 END IF;$s$);
 EXECUTE b;
END $$;
REVOKE ALL ON FUNCTION tw_accounting_prebilling_queue_legacy(uuid) FROM PUBLIC,anon,authenticated,service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
