BEGIN;
-- A historical achievement can belong to two source invoices. Keep that JV
-- pending until every source has been reposted; never recognize it twice.
DO $$ DECLARE b text;needle text;BEGIN
 b:=pg_get_functiondef('tw_accounting_pause_invoice_basis(uuid,text)'::regprocedure);
 needle:='j.status<>''posted''';
 IF strpos(b,needle)=0 THEN RAISE EXCEPTION 'Pause guard changed';END IF;
 b:=replace(b,needle,$s$(j.status<>'posted' AND NOT(j.status='pending' AND EXISTS(
 SELECT 1 FROM tw_accounting_invoice_basis_movements m JOIN tw_accounting_journals src ON src.id=m.source_journal_id
 WHERE m.journal_id=j.id AND src.id<>p_source AND src.status='pending')))$s$);
 b:=replace(b,'WHERE id=j.id;','WHERE id=j.id AND status=''posted'';'); EXECUTE b;
 b:=pg_get_functiondef('tw_accounting_resume_invoice_basis(uuid,jsonb)'::regprocedure);
 needle:='WHERE id IN(SELECT journal_id FROM tw_accounting_invoice_basis_movements WHERE source_journal_id=p_source);';
 IF strpos(b,needle)=0 THEN RAISE EXCEPTION 'Resume writer changed';END IF;
 b:=replace(b,needle,$s$WHERE id IN(SELECT journal_id FROM tw_accounting_invoice_basis_movements WHERE source_journal_id=p_source)
 AND NOT EXISTS(SELECT 1 FROM tw_accounting_invoice_basis_movements shared JOIN tw_accounting_journals src ON src.id=shared.source_journal_id
 WHERE shared.journal_id=tw_accounting_journals.id AND src.status<>'posted');$s$);
 needle:='SELECT * FROM tw_accounting_invoice_basis_lines WHERE journal_id=p_source AND deferred ORDER BY id';
 IF strpos(b,needle)=0 THEN RAISE EXCEPTION 'Recognition reconciliation changed';END IF;
 b:=replace(b,needle,$s$SELECT bl.* FROM tw_accounting_invoice_basis_lines bl JOIN tw_accounting_journals src ON src.id=bl.journal_id
 WHERE bl.deferred AND src.status='posted' AND (bl.journal_id=p_source OR bl.journal_id IN(
 SELECT shared.source_journal_id FROM tw_accounting_invoice_basis_movements own JOIN tw_accounting_invoice_basis_movements shared ON shared.journal_id=own.journal_id WHERE own.source_journal_id=p_source))
 AND NOT EXISTS(SELECT 1 FROM tw_accounting_invoice_basis_movements m JOIN tw_accounting_journals linked ON linked.id=m.journal_id WHERE m.source_journal_id=bl.journal_id AND linked.status<>'posted') ORDER BY bl.id$s$);
 EXECUTE b;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
