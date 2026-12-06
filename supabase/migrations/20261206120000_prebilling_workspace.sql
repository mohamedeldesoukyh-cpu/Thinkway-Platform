BEGIN;
CREATE FUNCTION public.tw_accounting_prebilling_queue(p_company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce((tw_module_access()->>'accounting')::boolean,false) THEN RAISE EXCEPTION 'Accounting access required' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(row ORDER BY row->>'campaign',row->>'assignment'),'[]') INTO result FROM (
 SELECT jsonb_build_object(
  'id',d.id,'campaign',h.name,'assignment',a.document_number,'name',a.name,'account',pl.account_name,
  'currency',t.currency,'original',(pl.foreign_debit+pl.foreign_credit)::text,
  'adjustments',(t.native-pl.foreign_debit-pl.foreign_credit)::text,'total',t.native::text,
  'achieved',round(t.native*t.achieved,2)::text,'recognized',t.recognized_native::text,
  'remaining',(t.native-t.recognized_native)::text,
  'available',greatest(0,least(t.native,round(t.native*t.achieved,2))-t.recognized_native)::text,
  'pending',j.status<>'posted' OR EXISTS(SELECT 1 FROM tw_accounting_pending_deferral_edits e WHERE e.deferral_id=d.id),
  'journal',j.id,'number',j.voucher_number,'date',j.entry_date,'year',y.id,
  'sources',coalesce((SELECT jsonb_agg(src) FROM (
   SELECT DISTINCT jsonb_build_object('journal',sj.id,'number',sj.voucher_number,'invoice',i.id,'invoiceNumber',i.document_number,'pending',sj.status<>'posted','year',sy.id) src
   FROM unnest(d.source_line_ids) s JOIN tw_accounting_journals sj ON sj.id::text=split_part(s,':',1)
   LEFT JOIN invoices i ON i.id=sj.source_invoice_id
   LEFT JOIN tw_accounting_years sy ON sy.company_id=sj.company_id AND sj.entry_date BETWEEN sy.start_date AND sy.end_date
  ) ss),'[]'),
  'movements',coalesce((SELECT jsonb_agg(jsonb_build_object('journal',mj.id,'number',mj.voucher_number,'date',mj.entry_date,'year',my.id,'kind',m.kind,'amount',m.foreign_amount::text,'status',mj.status) ORDER BY m.created_at,m.id)
   FROM tw_accounting_deferral_movements m JOIN tw_accounting_journals mj ON mj.id=m.journal_id
   LEFT JOIN tw_accounting_years my ON my.company_id=mj.company_id AND mj.entry_date BETWEEN my.start_date AND my.end_date
   WHERE m.deferral_id=d.id),'[]')) row
 FROM tw_accounting_live_deferrals d JOIN tw_accounting_journals j ON j.id=d.journal_id
 JOIN tw_accounting_journal_lines pl ON pl.journal_id=d.journal_id AND pl.line_number=d.pnl_line_number
 JOIN tw_accounting_accounts ac ON ac.company_id=d.company_id AND ac.code=pl.account_code AND ac.account_type='Revenue'
 JOIN campaign_lines a ON a.id=d.assignment_id JOIN campaign_headers h ON h.id=a.campaign_header_id
 LEFT JOIN tw_accounting_years y ON y.company_id=j.company_id AND j.entry_date BETWEEN y.start_date AND y.end_date
 CROSS JOIN LATERAL tw_accounting_deferral_totals(d.id) t WHERE d.company_id=p_company
 ) rows;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION tw_accounting_prebilling_queue(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION tw_accounting_prebilling_queue(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
