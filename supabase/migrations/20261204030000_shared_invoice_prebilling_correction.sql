BEGIN;
-- A historical deferral can combine revenue from several invoices. Offset the
-- original tracked pair in full, then immediately re-establish the remaining
-- invoices' share from their unchanged posted source lines in the same transaction.
-- This avoids modifying historical journal amounts or releasing another invoice.
DO $$ DECLARE body text;needle text;BEGIN
 SELECT pg_get_functiondef('tw_accounting_detach_invoice_prebilling(uuid,uuid,uuid,text)'::regprocedure) INTO body;
 needle:='IF EXISTS(SELECT 1 FROM unnest(d.source_line_ids) s WHERE split_part(s,'':'',1)<>p_journal::text) THEN
   RAISE EXCEPTION ''Prebilling combines multiple invoices. Review the shared deferral before correcting this invoice''; END IF;';
 body:=replace(body,chr(13),'');
 IF strpos(body,needle)=0 THEN RAISE EXCEPTION 'Shared prebilling guard changed; stop';END IF;
 body:=replace(body,needle,'');
 needle:='DELETE FROM tw_accounting_live_deferrals WHERE id=d.id;';
 IF strpos(body,needle)=0 THEN RAISE EXCEPTION 'Prebilling detach writer changed; stop';END IF;
 body:=replace(body,needle,needle||'
  IF EXISTS(SELECT 1 FROM unnest(d.source_line_ids) s WHERE split_part(s,'':'',1)<>p_journal::text) THEN
   PERFORM tw_accounting_defer_campaign_lines(p_company,today,
    ''Preserve shared prebilling / ''||d.id||'' / ''||p_invoice,
    jsonb_build_array(jsonb_build_object(''assignment'',d.assignment_id,''sources'',
     (SELECT jsonb_agg(s ORDER BY s) FROM unnest(d.source_line_ids) s WHERE split_part(s,'':'',1)<>p_journal::text))));
  END IF;');
 EXECUTE body;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
