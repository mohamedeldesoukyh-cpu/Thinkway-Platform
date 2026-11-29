BEGIN;
DO $$ DECLARE src text; patched text; BEGIN
 src:=pg_get_functiondef('tw_accounting_cost_post(uuid,uuid,integer,numeric)'::regprocedure);
 patched:=replace(src,'resolve_effective_exchange_rate(c.currency,base,c.document_date)',
   'tw_media_assignment_rate(c.assignment_line_id,''cost'',c.currency,base,c.document_date)');
 IF patched=src THEN RAISE EXCEPTION 'Cost posting FX patch did not match';END IF;
 EXECUTE patched;
END $$;
COMMIT;
