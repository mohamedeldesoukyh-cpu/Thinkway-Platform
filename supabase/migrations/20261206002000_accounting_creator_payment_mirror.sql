BEGIN;
ALTER TABLE creator_payment_entries ADD COLUMN accounting_settlement_id uuid REFERENCES tw_accounting_settlements(id);
CREATE UNIQUE INDEX creator_payment_accounting_source ON creator_payment_entries(accounting_settlement_id,assignment_id) WHERE accounting_settlement_id IS NOT NULL;
ALTER TABLE creator_payment_entries DROP CONSTRAINT creator_payment_entries_source_check;
ALTER TABLE creator_payment_entries ADD CONSTRAINT creator_payment_entries_source_check CHECK(source IN('manual','bank_export','accounting'));
ALTER TABLE creator_payment_entries DROP CONSTRAINT creator_payment_entries_original_amount_check;
ALTER TABLE creator_payment_entries DROP CONSTRAINT creator_payment_entries_payment_amount_check;
ALTER TABLE creator_payment_entries ADD CONSTRAINT creator_payment_original_amount CHECK(original_amount>0 OR source='accounting' AND original_amount<0);
ALTER TABLE creator_payment_entries ADD CONSTRAINT creator_payment_cash_amount CHECK(payment_amount>0 OR source='accounting' AND payment_amount<0);

CREATE FUNCTION public.tw_accounting_mirror_creator_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s tw_accounting_settlements%ROWTYPE; r record; io uuid; aux uuid; bank jsonb; paid numeric; total numeric;
BEGIN
 SELECT * INTO s FROM tw_accounting_settlements WHERE id=(to_jsonb(NEW)->>CASE WHEN TG_TABLE_NAME='tw_accounting_settlement_lines' THEN 'settlement_id' ELSE 'id' END)::uuid;
 IF s.vendor_id IS NULL THEN RETURN NULL; END IF;
 aux:=nullif(s.request->'value'->'auxiliaries'->>s.cash_account,'')::uuid;
 SELECT jsonb_build_object('auxiliary_id',x.id,'company_id',x.company_id,'account_code',s.cash_account,'auxiliary_number',x.number,'name',x.name,'currency',x.bank_currency) INTO bank FROM tw_accounting_auxiliaries x WHERE x.id=aux;
 FOR r IN
  WITH movements AS (
   SELECT a.id,l.amount FROM tw_accounting_settlement_lines l JOIN tw_accounting_cost_invoices c ON c.id=l.cost_id
   JOIN campaign_influencers a ON a.campaign_line_id=c.assignment_line_id AND a.influencer_id=c.vendor_id
   WHERE l.settlement_id=s.id AND NOT (s.kind='payment_apply' AND EXISTS(SELECT 1 FROM creator_payment_entries e WHERE e.accounting_settlement_id=s.parent_id AND e.assignment_id=a.id))
   UNION ALL
   SELECT a.id,s.advance_amount FROM campaign_influencers a WHERE a.influencer_id=s.vendor_id AND s.advance_amount<>0 AND (
    a.id=nullif(s.request->'value'->>'mediaAssignment','')::uuid OR
    s.kind='payment' AND EXISTS(SELECT 1 FROM creator_payment_entries e WHERE e.accounting_settlement_id=s.id AND e.assignment_id=a.id) OR
    s.kind='payment_refund' AND EXISTS(SELECT 1 FROM creator_payment_entries e WHERE e.accounting_settlement_id=s.parent_id AND e.assignment_id=a.id)
   )
  )
  SELECT a.id,a.campaign_header_id,a.currency,a.cost_before_vat,a.agreed_fee,a.cost_vat_percent,sum(m.amount) amount
  FROM movements m JOIN campaign_influencers a ON a.id=m.id GROUP BY a.id ORDER BY a.id
 LOOP
  PERFORM 1 FROM campaign_influencers WHERE id=r.id FOR UPDATE;
  IF trim(r.currency)<>s.currency THEN RAISE EXCEPTION 'The assignment and cost currencies differ. Correct the cost currency before settling this creator.'; END IF;
  SELECT id INTO io FROM vendor_ios WHERE assignment_id=r.id AND influencer_id=s.vendor_id ORDER BY is_superseded,created_at DESC,id LIMIT 1;
  IF io IS NULL THEN CONTINUE; END IF;
  IF r.amount=0 THEN CONTINUE; END IF;
  total:=coalesce(r.cost_before_vat,r.agreed_fee,0)*(1+coalesce(r.cost_vat_percent,0)/100);
  INSERT INTO creator_payment_entries(accounting_settlement_id,campaign_id,assignment_id,io_id,creator_name,original_currency,original_amount,original_total,original_fee,vat_percent,payment_currency,exchange_rate,payment_amount,status,source,payment_date,bank_reference,confirmed_at,confirmed_by,paying_auxiliary_id,paying_account,cleared_at)
  VALUES(s.id,r.campaign_header_id,r.id,io,s.party_name,s.currency,r.amount,greatest(total,abs(r.amount)),coalesce(r.cost_before_vat,r.agreed_fee,0),coalesce(r.cost_vat_percent,0),s.currency,1,r.amount,CASE WHEN s.status='posted' THEN 'paid' ELSE 'failed' END,'accounting',s.date,concat_ws(' · ',s.number,nullif(s.request->'value'->>'instrumentNumber',''),nullif(s.request->'value'->>'reference','')),s.created_at,s.created_by,aux,bank,CASE WHEN s.status<>'posted' THEN now() END)
  ON CONFLICT(accounting_settlement_id,assignment_id) WHERE accounting_settlement_id IS NOT NULL DO UPDATE SET
   status=excluded.status,cleared_at=excluded.cleared_at,
   original_amount=CASE WHEN s.status='posted' THEN excluded.original_amount ELSE creator_payment_entries.original_amount END,
   payment_amount=CASE WHEN s.status='posted' AND creator_payment_entries.payment_currency=excluded.payment_currency THEN excluded.payment_amount ELSE creator_payment_entries.payment_amount END,
   bank_reference=coalesce(creator_payment_entries.bank_reference,excluded.bank_reference),paying_auxiliary_id=coalesce(excluded.paying_auxiliary_id,creator_payment_entries.paying_auxiliary_id),paying_account=coalesce(excluded.paying_account,creator_payment_entries.paying_account);
  SELECT coalesce(sum(original_amount),0) INTO paid FROM creator_payment_entries WHERE assignment_id=r.id AND status='paid' AND cleared_at IS NULL;
  UPDATE campaign_influencers SET vendor_payment_status=(CASE WHEN paid>=total AND total>0 THEN 'paid' WHEN paid>0 THEN 'pending' ELSE 'unpaid' END)::vendor_payment_status,
   vendor_paid_at=CASE WHEN paid>=total AND total>0 THEN s.date::timestamptz ELSE NULL END WHERE id=r.id;
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.tw_accounting_mirror_creator_payment() FROM PUBLIC,anon,authenticated,service_role;
-- At commit, invoice allocations, bank auxiliaries and the posted journal are all
-- present. A failure rolls back the voucher and mirror together.
CREATE CONSTRAINT TRIGGER accounting_creator_payment_mirror AFTER INSERT OR UPDATE OF status ON tw_accounting_settlements DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.tw_accounting_mirror_creator_payment();
CREATE CONSTRAINT TRIGGER accounting_creator_allocation_mirror AFTER INSERT ON tw_accounting_settlement_lines DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.tw_accounting_mirror_creator_payment();

CREATE FUNCTION public.guard_accounting_creator_payment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF OLD.accounting_settlement_id IS NOT NULL AND pg_trigger_depth()<2 THEN RAISE EXCEPTION 'This payment belongs to Accounting. Open its voucher to allocate, refund or reverse it; Media is read-only.'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;RETURN NEW;
END $$;
CREATE TRIGGER guard_accounting_creator_payment BEFORE UPDATE OR DELETE ON creator_payment_entries FOR EACH ROW EXECUTE FUNCTION public.guard_accounting_creator_payment();
REVOKE ALL ON FUNCTION public.guard_accounting_creator_payment() FROM PUBLIC,anon,authenticated,service_role;

-- Use the assignment's current agreed total even when no legacy payment terms
-- row exists; cleared payments never contribute to the status.
CREATE OR REPLACE FUNCTION public.guard_creator_payment_ledger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE paid numeric;total numeric;
BEGIN
 IF EXISTS(SELECT 1 FROM creator_payment_entries WHERE assignment_id=OLD.id AND status IN('paid','exported') AND cleared_at IS NULL) THEN
  IF NEW.payment_batch_id IS DISTINCT FROM OLD.payment_batch_id OR NEW.currency IS DISTINCT FROM OLD.currency THEN RAISE EXCEPTION 'This assignment has a payment ledger. Correct its payments before changing currency or batch.'; END IF;
  SELECT coalesce(sum(original_amount),0) INTO paid FROM creator_payment_entries WHERE assignment_id=OLD.id AND status='paid' AND cleared_at IS NULL;
  total:=coalesce(NEW.cost_before_vat,NEW.agreed_fee,0)*(1+coalesce(NEW.cost_vat_percent,0)/100);
  IF NEW.vendor_payment_status IS DISTINCT FROM OLD.vendor_payment_status AND NEW.vendor_payment_status::text IS DISTINCT FROM (CASE WHEN paid>=total AND total>0 THEN 'paid' WHEN paid>0 THEN 'pending' ELSE 'unpaid' END) THEN RAISE EXCEPTION 'Payment status is calculated from the payment ledger. Correct the Accounting voucher instead.'; END IF;
 END IF;
 RETURN NEW;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
