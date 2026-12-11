\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE io uuid; token text:='signature-regression-token-not-for-delivery'; h text; result jsonb; snapshot text:='<html><body>Test IO 3 UGC</body></html>';
BEGIN
 INSERT INTO public.clients(id,document_number,name) VALUES('a1111111-1111-4111-8111-111111111111','CIO-SIGNING-QA-CLIENT','Synthetic Client IO signing');
 INSERT INTO public.brands(id,client_id,document_number,name) VALUES('a2222222-2222-4222-8222-222222222222','a1111111-1111-4111-8111-111111111111','CIO-SIGNING-QA-BRAND','Synthetic signing brand');
 INSERT INTO public.campaign_headers(id,client_id,brand_id,document_number,name) VALUES('a3333333-3333-4333-8333-333333333333','a1111111-1111-4111-8111-111111111111','a2222222-2222-4222-8222-222222222222','CIO-SIGNING-QA-CAMPAIGN','Synthetic Client IO signing');
 INSERT INTO public.client_ios(campaign_header_id,client_id,document_number,status) VALUES('a3333333-3333-4333-8333-333333333333','a1111111-1111-4111-8111-111111111111','CIO-SIGNING-QA-TEST','draft') RETURNING id INTO io;
 IF has_function_privilege('anon','public.sign_client_io(uuid,text,uuid,text,jsonb,text,text,text,timestamptz,text,inet,text)','execute') OR
    has_function_privilege('authenticated','public.sign_client_io(uuid,text,uuid,text,jsonb,text,text,text,timestamptz,text,inet,text)','execute') THEN RAISE EXCEPTION 'Public signing RPC bypass'; END IF;
 UPDATE public.client_ios SET status='sent',terms_html=snapshot,approval_token_hash=public.hash_io_approval_token(token),approval_token_consumed_hash=NULL,approval_token_expires_at=now()+interval '1 hour' WHERE id=io;
 h:=encode(sha256(convert_to(snapshot,'UTF8')),'hex');
 IF has_function_privilege('anon','public.get_client_io_signing_session(text,uuid,uuid)','execute') OR has_function_privilege('authenticated','public.get_client_io_signing_session(text,uuid,uuid)','execute') THEN RAISE EXCEPTION 'Public session RPC bypass'; END IF;
 result:=public.get_client_io_signing_session(token,NULL,NULL);
 IF result->'io'->>'id' IS DISTINCT FROM io::text THEN RAISE EXCEPTION 'Session not scoped to token'; END IF;
 BEGIN PERFORM public.get_client_io_signing_session(NULL,io,NULL); RAISE EXCEPTION 'Anonymous ID access succeeded';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%APPROVAL_INVALID%' THEN RAISE; END IF; END;
 BEGIN PERFORM public.approve_client_io_by_token(token,'Test',NULL); RAISE EXCEPTION 'Legacy bypass succeeded';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%SIGNATURE_REQUIRED%' THEN RAISE; END IF; END;
 BEGIN PERFORM public.approve_client_io_portal(io,'Test'); RAISE EXCEPTION 'Portal bypass succeeded';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%SIGNATURE_REQUIRED%' THEN RAISE; END IF; END;
 BEGIN PERFORM public.sign_client_io(io,'wrong-token',NULL,'Test Client','[[[0.1,0.1],[0.8,0.5]]]',h,snapshot||'<div data-io-signature="signed">Signed</div>',io||'/signed/test.pdf',now(),'client@example.invalid'); RAISE EXCEPTION 'Wrong token succeeded';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%APPROVAL_INVALID%' THEN RAISE; END IF; END;
 BEGIN PERFORM public.sign_client_io(io,token,NULL,'Test Client','[[[0.1,0.1],[0.8,0.5]]]',repeat('a',64),snapshot||'<div data-io-signature="signed">Signed</div>',io||'/signed/test.pdf',now(),'client@example.invalid'); RAISE EXCEPTION 'Stale document succeeded';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%DOCUMENT_CHANGED%' THEN RAISE; END IF; END;
 UPDATE public.client_ios SET approval_token_expires_at=now()-interval '1 second' WHERE id=io;
 BEGIN PERFORM public.sign_client_io(io,token,NULL,'Test Client','[[[0.1,0.1],[0.8,0.5]]]',h,snapshot||'<div data-io-signature="signed">Signed</div>',io||'/signed/test.pdf',now(),'client@example.invalid'); RAISE EXCEPTION 'Expired token succeeded';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%APPROVAL_EXPIRED%' THEN RAISE; END IF; END;
 UPDATE public.client_ios SET approval_token_expires_at=now()+interval '1 hour',is_superseded=true WHERE id=io;
 BEGIN PERFORM public.sign_client_io(io,token,NULL,'Test Client','[[[0.1,0.1],[0.8,0.5]]]',h,snapshot||'<div data-io-signature="signed">Signed</div>',io||'/signed/test.pdf',now(),'client@example.invalid'); RAISE EXCEPTION 'Superseded IO succeeded';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%APPROVAL_SUPERSEDED%' THEN RAISE; END IF; END;
 UPDATE public.client_ios SET is_superseded=false,approval_token_hash=public.hash_io_approval_token(token),approval_token_expires_at=now()+interval '1 hour' WHERE id=io;
 result:=public.sign_client_io(io,token,NULL,'Test Client','[[[0.1,0.1],[0.8,0.5]]]',h,snapshot||'<div data-io-signature="signed">Signed</div>',io||'/signed/test.pdf',now(),'client@example.invalid');
 IF (result->>'already_approved')::boolean OR NOT EXISTS(SELECT FROM public.client_ios WHERE id=io AND status='approved' AND approved_by_name='Test Client') THEN RAISE EXCEPTION 'Signature did not approve atomically'; END IF;
 IF NOT EXISTS(SELECT FROM public.client_io_signatures WHERE client_io_id=io AND document_hash=h AND source_html=snapshot) THEN RAISE EXCEPTION 'Missing snapshot evidence'; END IF;
 result:=public.sign_client_io(io,token,NULL,'Another Name','[[[0.1,0.1],[0.8,0.5]]]',h,snapshot||'<div data-io-signature="signed">Signed</div>',io||'/signed/other.pdf',now(),'client@example.invalid');
 IF NOT (result->>'already_approved')::boolean OR (SELECT signer_name FROM public.client_io_signatures WHERE client_io_id=io)<>'Test Client' THEN RAISE EXCEPTION 'Duplicate signature replaced evidence'; END IF;
 BEGIN UPDATE public.client_ios SET billing_terms='changed' WHERE id=io; RAISE EXCEPTION 'Signed terms changed';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%Create an amendment%' THEN RAISE; END IF; END;
 BEGIN UPDATE public.client_ios SET status='under_client_review' WHERE id=io; RAISE EXCEPTION 'Signed approval removed';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%Create an amendment%' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: token validation, expiry, supersession, unsigned bypass prevention, snapshot hash, atomic approval, replay, immutable terms';
END $$;
ROLLBACK;
