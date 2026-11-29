-- Development only. Fixtures and all receipt changes are rolled back.
BEGIN;
DO $$
DECLARE actor uuid; company uuid; account jsonb; ver integer; aux uuid; usd uuid; receipt uuid; inv uuid; client uuid; failed boolean; req uuid:=gen_random_uuid();
BEGIN
 SELECT p.id INTO actor FROM profiles p JOIN roles r ON r.id=p.role_id WHERE r.slug='super_admin' AND p.is_active LIMIT 1;
 SELECT id INTO client FROM clients LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2')::text,true);
 SET LOCAL ROLE authenticated;
 company:=tw_accounting_create_company('QA receiving account rollback','EG','EGP','2026-01-01','[{"code":"100000","name":"Assets","parent":null,"type":"Asset","normal":"Debit","kind":"Group"},{"code":"112001","name":"Banks","parent":"100000","type":"Asset","normal":"Debit","kind":"Posting"}]');
 SELECT to_jsonb(a),version INTO account,ver FROM tw_accounting_accounts a WHERE company_id=company AND code='112001';
 PERFORM tw_accounting_account_save(account||'{"has_auxiliary":true}',ver,'[{"number":1,"name":"Receivable bank"}]');
 SELECT id INTO aux FROM collection_receiving_accounts() WHERE company_id=company;
 IF aux IS NULL THEN RAISE EXCEPTION 'New auxiliary did not appear in Collections'; END IF;
 usd:=tw_accounting_bank_currency_auxiliary(company,aux,'USD');
 IF (collection_receiving_account(aux,'EGP')->>'auxiliary_id')::uuid<>aux THEN RAISE EXCEPTION 'Wrong stored account'; END IF;
 failed:=false;BEGIN PERFORM collection_receiving_account(usd,'EGP');EXCEPTION WHEN OTHERS THEN failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'Wrong currency accepted'; END IF;
 receipt:=record_collection_advance_with_account(req,client,NULL,150,'EGP',CURRENT_DATE,'bank_transfer','QA rollback','',aux);
 IF (SELECT metadata->'receiving_account'->>'auxiliary_id' FROM payments WHERE id=receipt)<>aux::text THEN RAISE EXCEPTION 'Receipt account lost'; END IF;
 IF record_collection_advance_with_account(req,client,NULL,150,'EGP',CURRENT_DATE,'bank_transfer','QA rollback','',aux)<>receipt THEN RAISE EXCEPTION 'Retry duplicated receipt'; END IF;
 INSERT INTO invoices(document_number,client_id,status,subtotal,total,currency,issue_date,created_by) VALUES('ROLLBACK-'||gen_random_uuid(),client,'sent',100,100,'EGP',CURRENT_DATE,actor) RETURNING id INTO inv;
 PERFORM settle_collection_advance(receipt,inv,50,0);
 IF EXISTS(SELECT 1 FROM payments WHERE (id=receipt OR advance_source_id=receipt) AND metadata->'receiving_account'->>'auxiliary_id' IS DISTINCT FROM aux::text) THEN RAISE EXCEPTION 'Split lost receiving account'; END IF;
 PERFORM revise_collection_payment_with_account(receipt,1,90,CURRENT_DATE,'bank_transfer','QA rollback','','Account correction',aux);
 IF NOT EXISTS(SELECT 1 FROM collection_audit_logs WHERE entity_id=receipt AND action='receiving_account_revised') THEN RAISE EXCEPTION 'Correction audit missing'; END IF;
 failed:=false;BEGIN PERFORM revise_collection_payment_with_account(receipt,1,80,CURRENT_DATE,'bank_transfer','','','Stale correction',aux);EXCEPTION WHEN OTHERS THEN failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'Stale correction accepted'; END IF;
 PERFORM set_config('request.jwt.claim.sub','',true); PERFORM set_config('request.jwt.claims','{}',true);
 failed:=false;BEGIN PERFORM collection_receiving_accounts();EXCEPTION WHEN OTHERS THEN failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'Anonymous directory read allowed'; END IF;
END $$;
ROLLBACK;
