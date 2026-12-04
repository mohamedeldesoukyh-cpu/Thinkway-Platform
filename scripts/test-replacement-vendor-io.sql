-- Development only. All fixture changes roll back.
BEGIN;
DO $$
DECLARE actor uuid; v vendor_ios%ROWTYPE; a campaign_influencers%ROWTYPE; l campaign_lines%ROWTYPE; h campaign_headers%ROWTYPE;
 replacement uuid; original uuid; result uuid; fresh vendor_ios%ROWTYPE; blocked boolean; before_io jsonb;
BEGIN
 SELECT p.id INTO STRICT actor FROM profiles p JOIN roles r ON r.id=p.role_id WHERE r.slug='super_admin' AND p.is_active LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 SELECT x.* INTO STRICT v FROM vendor_ios x JOIN campaign_influencers ci ON ci.id=x.assignment_id
 WHERE NOT campaign_accounting_is_posted(x.campaign_header_id) AND ci.campaign_line_id IS NOT NULL AND NOT x.is_superseded LIMIT 1;
 SELECT * INTO STRICT a FROM campaign_influencers WHERE id=v.assignment_id;
 SELECT * INTO STRICT l FROM campaign_lines WHERE id=a.campaign_line_id;
 SELECT * INTO STRICT h FROM campaign_headers WHERE id=v.campaign_header_id;
 h.id:=gen_random_uuid();h.document_number:='QA-REPLACE-'||h.id;h.name:=h.document_number;h.slug:=NULL;h.route_short_id:=NULL;
 INSERT INTO campaign_headers(id,document_number,name,client_id,brand_id,currency_code,created_by) VALUES(h.id,h.document_number,h.name,h.client_id,h.brand_id,h.currency_code,actor);
 l.campaign_header_id:=h.id;a.campaign_header_id:=h.id;a.campaign_id:=h.id;v.campaign_header_id:=h.id;
 original:=a.influencer_id;
 SELECT id INTO STRICT replacement FROM influencers WHERE id<>original LIMIT 1;
 l.id:=gen_random_uuid();l.document_number:='QA-REPLACE-'||l.id;l.invoice_id:=NULL;l.vendor_io_id:=NULL;
 l.metadata:=coalesce(l.metadata,'{}')-'pending_vendor_io_id';l.cost_locked:=false;l.revenue_locked:=false;l.vendor_assignment_locked:=false;
 l.billing_status:='draft';l.operational_status:='draft';l.source_quotation_item_id:=NULL;l.source_quotation_id:=NULL;
 INSERT INTO campaign_lines SELECT l.*;
 a.id:=gen_random_uuid();a.campaign_line_id:=l.id;a.merge_record_key:='00000000-0000-0000-0000-000000000000';a.vendor_payment_status:='unpaid';a.vendor_paid_at:=NULL;a.payment_batch_id:=NULL;
 INSERT INTO campaign_influencers SELECT a.*;
 v.id:=gen_random_uuid();v.assignment_id:=a.id;v.influencer_id:=original;v.document_number:='QA-VIO-'||v.id;v.root_vendor_io_id:=v.id;v.replaces_vendor_io_id:=NULL;v.is_superseded:=false;
 v.status:='generated';v.sent_at:=NULL;v.delivered_at:=NULL;v.approved_at:=NULL;v.delivery_status:=NULL;v.delivery_method:=NULL;v.approved_revision_number:=NULL;
 v.terms_html:='Old creator snapshot';v.generated_pdf_url:='old.pdf';v.approval_token_hash:=NULL;
 INSERT INTO vendor_ios SELECT v.*;
 INSERT INTO vendor_io_lines(vendor_io_id,campaign_line_id) VALUES(v.id,l.id);
 UPDATE campaign_lines SET vendor_io_id=v.id WHERE id=l.id;
 UPDATE campaign_influencers SET influencer_id=replacement WHERE id=a.id;
 SELECT to_jsonb(x) INTO before_io FROM vendor_ios x WHERE id=v.id;
 result:=sync_replacement_vendor_io(l.id,false);
 SELECT * INTO fresh FROM vendor_ios WHERE id=result;
 IF result<>v.id OR fresh.influencer_id<>replacement OR fresh.status<>'draft' OR fresh.terms_html IS NOT NULL OR fresh.generated_pdf_url IS NOT NULL THEN RAISE EXCEPTION 'Unissued IO replacement failed'; END IF;
 -- The posted-revenue exception permits only identity/document invalidation.
 before_io:=before_io||jsonb_build_object('amount',fresh.amount,'currency_code',fresh.currency_code);
 IF NOT vendor_io_replacement_identity_only(before_io,to_jsonb(fresh)) THEN RAISE EXCEPTION 'Audited identity correction blocked'; END IF;
 IF vendor_io_replacement_identity_only(before_io,to_jsonb(fresh)||jsonb_build_object('amount',fresh.amount+1)) THEN RAISE EXCEPTION 'Identity correction allowed amount change'; END IF;
 IF vendor_io_replacement_identity_only(before_io||jsonb_build_object('sent_at',now()),to_jsonb(fresh)) THEN RAISE EXCEPTION 'Identity correction allowed issued document'; END IF;
 -- A sent IO must remain historical; replacement gets a distinct draft revision.
 UPDATE vendor_ios SET status='sent',sent_at=now(),terms_html='Issued replacement snapshot',signing_document_html='Issued replacement snapshot' WHERE id=v.id;
 UPDATE vendor_ios SET signing_document_html='Issued replacement snapshot' WHERE id=v.id;
 UPDATE campaign_influencers SET influencer_id=original WHERE id=a.id;
 result:=sync_replacement_vendor_io(l.id,false);
 SELECT * INTO fresh FROM vendor_ios WHERE id=result;
 IF result=v.id OR fresh.influencer_id<>original OR fresh.status<>'draft' OR fresh.signing_document_html IS NOT NULL OR fresh.terms_html IS NOT NULL THEN RAISE EXCEPTION 'Issued IO replacement revision failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM vendor_ios WHERE id=v.id AND is_superseded AND influencer_id=replacement AND signing_document_html='Issued replacement snapshot') THEN RAISE EXCEPTION 'Historical document changed: %', (SELECT jsonb_build_object('creator',influencer_id,'superseded',is_superseded,'snapshot',signing_document_html) FROM vendor_ios WHERE id=v.id); END IF;
 IF (SELECT vendor_io_id FROM campaign_lines WHERE id=l.id)<>result THEN RAISE EXCEPTION 'Current link stale'; END IF;
 -- Do not transfer paid assignments to another creator.
 UPDATE campaign_influencers SET vendor_payment_status='paid' WHERE id=a.id;
 blocked:=false;
 BEGIN PERFORM sync_replacement_vendor_io(l.id,true); EXCEPTION WHEN raise_exception THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Payment guard bypassed'; END IF;
 RAISE NOTICE 'PASS: unissued refresh, issued revision, history preservation, current linkage, paid guard';
END $$;
ROLLBACK;



