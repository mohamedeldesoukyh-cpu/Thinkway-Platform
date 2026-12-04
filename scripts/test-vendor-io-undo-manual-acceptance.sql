-- Development only: all fixture records and changes roll back.
BEGIN;
DO $$
DECLARE actor uuid; v vendor_ios%ROWTYPE; a campaign_influencers%ROWTYPE; before_row jsonb; after_row jsonb; blocked boolean; token text; sig vendor_io_signatures%ROWTYPE;
BEGIN
 SELECT p.id INTO actor FROM profiles p JOIN roles r ON r.id=p.role_id WHERE r.slug='super_admin' AND p.is_active LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2')::text,true);
 SELECT * INTO STRICT v FROM vendor_ios x WHERE NOT campaign_accounting_is_posted(x.campaign_header_id) AND x.status<>'cancelled' AND NOT x.is_superseded LIMIT 1;
 SELECT * INTO STRICT a FROM campaign_influencers WHERE id=v.assignment_id;
 a.id:=gen_random_uuid();a.merge_record_key:=a.id;
 INSERT INTO campaign_influencers SELECT a.*;
 v.id:=gen_random_uuid();v.assignment_id:=a.id;v.document_number:='QA-UNDO-'||v.id;v.replaces_vendor_io_id:=NULL;v.root_vendor_io_id:=v.id;
 v.status:='approved';v.approved_at:=now();v.approved_by_name:='QA manual approval';v.approved_by_email:='qa@example.invalid';v.approved_revision_number:=v.revision_number;
 v.delivery_method:='manual';v.delivery_status:='completed';v.attachment_url:=NULL;v.approval_token_hash:=NULL;v.approval_token_expires_at:=NULL;v.approval_token_consumed_hash:=NULL;
 INSERT INTO vendor_ios SELECT v.*;
 SET LOCAL ROLE authenticated;
 IF vendor_io_manual_acceptance_can_undo(v.id) THEN RAISE EXCEPTION 'Unproven manual approval must not be undoable'; END IF;
 RESET ROLE;
 INSERT INTO io_notifications(io_type,io_id,event_type,payload) VALUES('vendor',v.id,'vendor_io_approved',jsonb_build_object('notification_kind','manual_approval_recorded','approved_at',v.approved_at));
 -- Even when a manual notification exists, a real signature wins.
 BEGIN
   SELECT * INTO STRICT sig FROM vendor_io_signatures LIMIT 1;
   sig.vendor_io_id:=v.id;sig.revision_number:=v.revision_number;
   INSERT INTO vendor_io_signatures SELECT sig.*;
   IF vendor_io_manual_acceptance_can_undo(v.id) THEN RAISE EXCEPTION 'Signed approval offered undo'; END IF;
   blocked:=false;BEGIN PERFORM undo_vendor_io_manual_acceptance(v.id,v.campaign_header_id,v.approved_at,'Must not undo signed approval'); EXCEPTION WHEN raise_exception THEN blocked:=true;END;
   IF NOT blocked THEN RAISE EXCEPTION 'Signed approval was undone'; END IF;
   RAISE SQLSTATE 'ZX001';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; -- Roll back only the signature fixture.
 END;
 SELECT to_jsonb(x) INTO before_row FROM vendor_ios x WHERE id=v.id;
 -- The accounting exception accepts only the audited status correction.
 INSERT INTO io_notifications(io_type,io_id,event_type,payload) VALUES('vendor',v.id,'io_pending_approval',jsonb_build_object('notification_kind','manual_approval_undone','actor_id',actor,'previous_approved_at',v.approved_at,'reason','Mistaken acceptance'));
 after_row:=before_row||jsonb_build_object('status','sent','approved_at',NULL,'approved_by_name',NULL,'approved_by_email',NULL,'approved_revision_number',NULL,'approval_token_hash',NULL,'approval_token_expires_at',NULL,'updated_by',actor,'updated_at',now());
 IF NOT vendor_io_manual_acceptance_undo_only(before_row,after_row) THEN RAISE EXCEPTION 'Audited status correction blocked by guard'; END IF;
 IF vendor_io_manual_acceptance_undo_only(before_row,after_row||jsonb_build_object('amount',v.amount+1)) THEN RAISE EXCEPTION 'Guard allowed commercial change'; END IF;
 SET LOCAL ROLE authenticated;
 IF NOT vendor_io_manual_acceptance_can_undo(v.id) THEN RAISE EXCEPTION 'Manual acceptance not eligible'; END IF;
 blocked:=false;BEGIN PERFORM undo_vendor_io_manual_acceptance(v.id,v.campaign_header_id,v.approved_at-interval '1 second','Mistaken acceptance'); EXCEPTION WHEN serialization_failure THEN blocked:=true;END;
 IF NOT blocked THEN RAISE EXCEPTION 'Stale acceptance was undone'; END IF;
 PERFORM undo_vendor_io_manual_acceptance(v.id,v.campaign_header_id,v.approved_at,'Mistaken acceptance');
 SELECT to_jsonb(x) INTO after_row FROM vendor_ios x WHERE id=v.id;
 IF after_row->>'status'<>'sent' OR after_row->>'approved_at' IS NOT NULL THEN RAISE EXCEPTION 'Acceptance not cleared'; END IF;
 IF (before_row-ARRAY['status','approved_at','approved_by_name','approved_by_email','approved_revision_number','approval_token_hash','approval_token_expires_at','updated_by','updated_at']) IS DISTINCT FROM
    (after_row-ARRAY['status','approved_at','approved_by_name','approved_by_email','approved_revision_number','approval_token_hash','approval_token_expires_at','updated_by','updated_at']) THEN RAISE EXCEPTION 'Unrelated IO fields changed'; END IF;
 IF vendor_io_manual_acceptance_can_undo(v.id) THEN RAISE EXCEPTION 'Repeated undo offered'; END IF;
 IF NOT EXISTS(SELECT 1 FROM io_notifications WHERE io_id=v.id AND payload->>'notification_kind'='manual_approval_undone' AND payload->>'reason'='Mistaken acceptance') THEN RAISE EXCEPTION 'Undo audit missing'; END IF;
 RESET ROLE;
 IF NOT vendor_io_undone_acceptance_delivery_only(after_row,after_row||jsonb_build_object('approval_token_hash','fresh','sent_at',now())) THEN RAISE EXCEPTION 'Unchanged resend blocked'; END IF;
 IF vendor_io_undone_acceptance_delivery_only(after_row,after_row||jsonb_build_object('amount',v.amount+1)) THEN RAISE EXCEPTION 'Resend allows financial edits'; END IF;
 IF vendor_io_undone_acceptance_delivery_only(after_row,after_row||jsonb_build_object('signing_document_html','Changed terms')) THEN RAISE EXCEPTION 'Resend allows document substitution'; END IF;
 SET LOCAL ROLE authenticated;
 token:=send_vendor_io(v.id,actor);
 IF token IS NULL OR length(token)=0 THEN RAISE EXCEPTION 'Normal send did not create a new approval link'; END IF;
 RESET ROLE;
 RAISE NOTICE 'PASS: manual provenance, stale-state guard, audit, preserved fields, and fresh send token';
END $$;
ROLLBACK;


