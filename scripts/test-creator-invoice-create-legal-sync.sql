BEGIN;
DO $$
DECLARE actor uuid; a campaign_influencers; n text:='ROLLBACK-'||gen_random_uuid(); i creator_supplier_invoices; failed boolean; before_count integer; before_sum numeric; file_path text; snapshot jsonb; company uuid;
BEGIN
 SELECT p.id INTO actor FROM profiles p JOIN roles r ON r.id=p.role_id WHERE p.is_active AND r.slug='super_admin' LIMIT 1;
 SELECT ci.* INTO a FROM campaign_influencers ci JOIN campaign_lines l ON l.id=ci.campaign_line_id WHERE ci.cost_vat_percent=0 AND l.cost_before_vat>0 AND ci.vendor_payment_status<>'paid' AND NOT EXISTS(SELECT 1 FROM creator_supplier_invoices WHERE assignment_id=ci.id) AND NOT EXISTS(SELECT 1 FROM creator_payment_entries WHERE assignment_id=ci.id AND status='exported') LIMIT 1;
 IF actor IS NULL OR a.id IS NULL THEN RAISE EXCEPTION 'Missing dev test fixture'; END IF;
 UPDATE influencers SET metadata=coalesce(metadata,'{}')||'{"has_management_agency":false}',email='before@example.test',legal_name='Before' WHERE id=a.influencer_id;
 SELECT count(*),coalesce(sum(original_amount),0) INTO before_count,before_sum FROM creator_payment_entries WHERE assignment_id=a.id;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 file_path:=actor::text||'/rollback-'||gen_random_uuid()||'.pdf';
 INSERT INTO storage.objects(bucket_id,name) VALUES('creator-invoices',file_path);
 SET LOCAL ROLE authenticated;

 company:=create_creator_invoice_with_legal_details(jsonb_build_object('request_id',gen_random_uuid(),'assignment_id',a.id,'status','received','invoice_number',n,'invoice_date',CURRENT_DATE-1,'country_code','EG','currency','EGP','supplier_name','New invoice legal','supplier_email','new@example.test','cr_number','CR-NEW','vat_number','VAT-NEW','tax_registration_number','TAX-NEW','subtotal',100,'vat_amount',14,'storage_path',file_path));
 SELECT * INTO i FROM creator_supplier_invoices WHERE id=company;
 IF i.id IS NULL OR i.storage_path<>file_path OR i.vat_number<>'VAT-NEW' THEN RAISE EXCEPTION 'New invoice missing details or attachment'; END IF;
 IF NOT EXISTS(SELECT 1 FROM influencers WHERE id=a.influencer_id AND legal_name='New invoice legal' AND email='new@example.test' AND metadata->>'trade_license'='CR-NEW' AND metadata->>'vat_number'='VAT-NEW' AND tax_registration_number='TAX-NEW') THEN RAISE EXCEPTION 'New invoice profile not synchronized'; END IF;
 IF create_creator_invoice_with_legal_details(jsonb_build_object('request_id',i.request_id,'assignment_id',a.id))<>i.id THEN RAISE EXCEPTION 'Retry not idempotent'; END IF;
 IF (SELECT count(*) FROM creator_supplier_invoices WHERE assignment_id=a.id)<>1 THEN RAISE EXCEPTION 'Duplicate invoice'; END IF;
 IF (SELECT count(*) FROM creator_payment_entries WHERE assignment_id=a.id)<>before_count OR (SELECT coalesce(sum(original_amount),0) FROM creator_payment_entries WHERE assignment_id=a.id)<>before_sum THEN RAISE EXCEPTION 'Payments changed'; END IF;
 RAISE NOTICE 'PASS standalone invoice creation, legal identity, attachment, idempotent retry, payments unchanged';
END $$;
ROLLBACK;
