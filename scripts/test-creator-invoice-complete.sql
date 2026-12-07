BEGIN;
DO $$
DECLARE actor uuid; a campaign_influencers; n text:='ROLLBACK-'||gen_random_uuid(); i creator_supplier_invoices; failed boolean; before_count integer; before_sum numeric; file_path text; snapshot jsonb; company uuid;
BEGIN
 SELECT p.id INTO actor FROM profiles p JOIN roles r ON r.id=p.role_id WHERE p.is_active AND r.slug='super_admin' LIMIT 1;
 SELECT ci.* INTO a FROM campaign_influencers ci JOIN campaign_lines l ON l.id=ci.campaign_line_id WHERE ci.cost_vat_percent=0 AND l.cost_before_vat>0 AND ci.vendor_payment_status<>'paid' AND NOT EXISTS(SELECT 1 FROM creator_supplier_invoices WHERE assignment_id=ci.id) AND NOT EXISTS(SELECT 1 FROM creator_payment_entries WHERE assignment_id=ci.id AND status='exported') LIMIT 1;
 IF actor IS NULL OR a.id IS NULL THEN RAISE EXCEPTION 'Missing dev test fixture'; END IF;
 SELECT count(*),coalesce(sum(original_amount),0) INTO before_count,before_sum FROM creator_payment_entries WHERE assignment_id=a.id;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 file_path:=actor::text||'/rollback-'||gen_random_uuid()||'.pdf';
 INSERT INTO storage.objects(bucket_id,name) VALUES('creator-invoices',file_path);
 SET LOCAL ROLE authenticated;
 PERFORM save_creator_payment_invoice_complete(a.id,n,CURRENT_DATE-1,'EG',false,0,0,NULL,jsonb_build_object('supplier_name','Invoice legal name','supplier_address','Address','tax_registration_number','VAT-TEST','description','Services','notes','Test','due_date',CURRENT_DATE,'storage_path',file_path));
 SELECT * INTO i FROM creator_supplier_invoices WHERE assignment_id=a.id;
 IF i.invoice_number<>n OR NOT i.confirmed OR i.status<>'received' OR i.storage_path<>file_path OR i.supplier_name<>'Invoice legal name' OR i.revision<>2 THEN RAISE EXCEPTION 'Complete invoice was not saved';END IF;
 failed:=false;BEGIN
  PERFORM save_creator_payment_invoice_complete(a.id,n||'-changed',CURRENT_DATE-1,'EG',false,2,0,NULL,jsonb_build_object('supplier_name',''));
 EXCEPTION WHEN OTHERS THEN failed:=true; END;
 IF NOT failed OR (SELECT revision FROM creator_supplier_invoices WHERE id=i.id)<>2 OR (SELECT invoice_number FROM creator_supplier_invoices WHERE id=i.id)<>n THEN RAISE EXCEPTION 'Invalid metadata partially saved invoice';END IF;
 failed:=false;BEGIN
  PERFORM save_creator_payment_invoice_complete(a.id,n,CURRENT_DATE-1,'EG',false,0,0,NULL,NULL);
 EXCEPTION WHEN OTHERS THEN failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'Stale revision accepted';END IF;
 PERFORM save_creator_payment_invoice_complete(a.id,n,CURRENT_DATE-1,'EG',false,2,0,NULL,jsonb_build_object('supplier_name','Updated legal name','notes','No new attachment'));
 IF (SELECT storage_path FROM creator_supplier_invoices WHERE id=i.id)<>file_path THEN RAISE EXCEPTION 'Existing attachment lost';END IF;
 IF (SELECT count(*) FROM creator_supplier_invoices WHERE assignment_id=a.id)<>1 THEN RAISE EXCEPTION 'Duplicate invoice'; END IF;
 IF (SELECT count(*) FROM creator_payment_entries WHERE assignment_id=a.id)<>before_count OR (SELECT coalesce(sum(original_amount),0) FROM creator_payment_entries WHERE assignment_id=a.id)<>before_sum THEN RAISE EXCEPTION 'Payments changed';END IF;
 PERFORM set_config('request.jwt.claim.sub','',true);failed:=false;BEGIN
  PERFORM save_creator_payment_invoice_complete(a.id,n,CURRENT_DATE-1,'EG',false,4,0,NULL,NULL);
 EXCEPTION WHEN OTHERS THEN failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'Unauthorized save accepted'; END IF;
 RAISE NOTICE 'PASS: atomic invoice/details/file save, confirmed invoice, invalid-details rollback, revision/auth guards, retained attachment, no duplicate invoice or payment';
END $$;
ROLLBACK;
