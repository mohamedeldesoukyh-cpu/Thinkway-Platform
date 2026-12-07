BEGIN;
-- Consolidate receipt allocations in report rows only; posted entries remain intact.
DO $$ DECLARE body text; old text; BEGIN
 body:=pg_get_functiondef('tw_accounting_statement_filtered(uuid,date,date,text,text,uuid,text,integer,uuid,jsonb)'::regprocedure);
 old:='CASE WHEN transaction_type IN(''invoice'',''cost'',''receipt'',''payment'') THEN';
 IF strpos(body,old)=0 THEN RAISE EXCEPTION 'Statement grouping contract changed'; END IF;
 body:=replace(body,old,'CASE WHEN transaction_type=''receipt'' THEN ''receipt'' WHEN transaction_type IN(''invoice'',''cost'',''payment'') THEN');
 body:=replace(body,'CASE WHEN grouped_count>1 THEN','CASE WHEN grouped_count>1 AND payload->>''transaction_type''<>''receipt'' THEN');
 old:='reference,description,entered_description,creator,transaction_type';
 IF strpos(body,old)=0 THEN RAISE EXCEPTION 'Statement detail projection changed'; END IF;
 body:=replace(body,old,'reference,description,entered_description,settled_invoice_numbers,creator,transaction_type');
 old:='l.client_code,l.vendor_code,l.foreign_debit';
 IF strpos(body,old)=0 THEN RAISE EXCEPTION 'Statement source projection changed'; END IF;
 body:=replace(body,old,$patch$(SELECT string_agg(DISTINCT si.document_number, ', ' ORDER BY si.document_number)
 FROM tw_accounting_settlement_lines sl JOIN invoices si ON si.id=sl.invoice_id
 WHERE sl.settlement_id=st.id) settled_invoice_numbers,l.client_code,l.vendor_code,l.foreign_debit$patch$);
 EXECUTE body;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
