BEGIN;
-- User-approved correction policy: retain receipts/cash JVs, replace only the
-- invoice JV, and never finalize a corrected total below money already received.
DO $$ DECLARE body text; needle text; BEGIN
 SELECT pg_get_functiondef('tw_accounting_unpost_invoice(uuid,uuid,integer,text)'::regprocedure) INTO body;
 needle:='IF coalesce(i.amount_paid,0)<>0 OR i.status::text IN (''paid'',''partial'',''void'') THEN RAISE EXCEPTION ''Resolve payments or cancellation before correcting this invoice''; END IF;';
 IF strpos(body,needle)=0 THEN RAISE EXCEPTION 'Invoice unpost guard changed; stop'; END IF;
 EXECUTE replace(body,needle,'IF i.status::text=''void'' THEN RAISE EXCEPTION ''Cancelled invoices cannot be corrected''; END IF;');
 SELECT pg_get_functiondef('tw_accounting_invoice_correction_allowed(uuid)'::regprocedure) INTO body;
 needle:='AND i.status::text NOT IN (''paid'',''partial'',''void'') AND coalesce(i.amount_paid,0)=0';
 IF strpos(body,needle)=0 THEN RAISE EXCEPTION 'Invoice correction guard changed; stop'; END IF;
 EXECUTE replace(body,needle,'AND i.status::text<>''void''');
END $$;

CREATE FUNCTION public.guard_corrected_invoice_received_amount() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM tw_accounting_invoice_submissions WHERE invoice_id=OLD.id AND journal_id IS NOT NULL)
 AND NEW.regeneration_status<>'pending_regeneration' AND NEW.total<NEW.amount_paid THEN
  RAISE EXCEPTION 'Corrected invoice total cannot be less than the amount already received. Receipts and cash/bank journals are preserved.' USING ERRCODE='check_violation';
 END IF;
 IF OLD.regeneration_status='pending_regeneration' AND NEW.regeneration_status='active' AND NEW.amount_paid>0 THEN
  NEW.status:=CASE WHEN NEW.amount_paid>=NEW.total THEN 'paid'::invoice_status ELSE 'partial'::invoice_status END;
  NEW.collection_status:=CASE WHEN NEW.amount_paid>=NEW.total THEN 'collected' ELSE 'partial' END;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_corrected_invoice_received_amount() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER zz_corrected_invoice_received_floor BEFORE UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION guard_corrected_invoice_received_amount();
NOTIFY pgrst,'reload schema';
COMMIT;
