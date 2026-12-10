-- Development only: every fixture and sequence transaction is rolled back.
BEGIN;
DO $$
DECLARE creator uuid:=gen_random_uuid(); actor uuid; account uuid; d jsonb; kind text;
BEGIN
 SELECT p.id INTO actor FROM profiles p JOIN roles r ON r.id=p.role_id WHERE p.is_active AND r.slug='super_admin' LIMIT 1;
 INSERT INTO influencers(id,display_name,email,legal_name,metadata) VALUES(creator,'Isolated legal sync fixture','personal@example.test','Personal legal','{"has_management_agency":false}');
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 SET LOCAL ROLE authenticated;
 d:=jsonb_build_object('aaib_nickname','legal-'||creator,'beneficiary_name','Bank legal','account_number','0011223344','iban','','swift','TESTAEAA','bank_name','Test Bank','bank_branch','','aaib_country','AE','aaib_currency','USD','aaib_registered',true,'aaib_email','bank@example.test');
 account:=save_creator_bank_account(creator,null,d,true);
 IF NOT EXISTS(SELECT 1 FROM influencers WHERE id=creator AND email='bank@example.test' AND legal_name='Bank legal') THEN RAISE EXCEPTION 'Bank identity not shared'; END IF;
 UPDATE influencers SET email='overview@example.test' WHERE id=creator;
 IF NOT EXISTS(SELECT 1 FROM influencer_bank_accounts WHERE id=account AND aaib_details->>'aaib_email'='overview@example.test') THEN RAISE EXCEPTION 'Overview email not shared with bank'; END IF;
 UPDATE influencers SET metadata=metadata||'{"has_management_agency":true,"agency_name":"Agency","agency_email":"rep@example.test"}' WHERE id=creator;
 IF NOT EXISTS(SELECT 1 FROM influencer_bank_accounts WHERE id=account AND aaib_details->>'aaib_email'='rep@example.test') THEN RAISE EXCEPTION 'Agency advice email not synchronized'; END IF;
 PERFORM save_creator_bank_account(creator,account,d||'{"beneficiary_name":"New agency","aaib_email":"new-rep@example.test"}',true);
 IF NOT EXISTS(SELECT 1 FROM influencers WHERE id=creator AND email='overview@example.test' AND legal_name='Bank legal' AND metadata->>'agency_name'='New agency' AND metadata->>'agency_email'='new-rep@example.test') THEN RAISE EXCEPTION 'Representative bank overwrote personal identity'; END IF;
 UPDATE influencers SET email='personal-updated@example.test' WHERE id=creator;
 IF NOT EXISTS(SELECT 1 FROM influencer_bank_accounts WHERE id=account AND aaib_details->>'aaib_email'='new-rep@example.test') THEN RAISE EXCEPTION 'Personal email overwrote agency advice'; END IF;
 FOREACH kind IN ARRAY ARRAY['trade_license','vat_certificate','tax_card','agency_trade_license','agency_vat_certificate','agency_tax_card'] LOOP
  INSERT INTO influencer_documents(influencer_id,document_type,file_name,storage_path,uploaded_by) VALUES(creator,kind::influencer_document_type,kind||'.pdf',creator||'/'||kind||'/fixture.pdf',actor);
 END LOOP;
 IF (SELECT count(*) FROM influencer_documents WHERE influencer_id=creator)<>6 THEN RAISE EXCEPTION 'Missing shared legal documents'; END IF;
 RAISE NOTICE 'PASS bank/profile email and legal name, representative isolation, advice routing, six document types and permissions';
END $$;
ROLLBACK;
