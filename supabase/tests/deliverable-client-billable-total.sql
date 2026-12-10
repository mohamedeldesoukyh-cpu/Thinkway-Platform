-- Development only; no business rows or document numbers are written.
\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE billable_test (LIKE public.assignment_deliverables INCLUDING DEFAULTS);
CREATE TRIGGER calculate BEFORE INSERT OR UPDATE ON billable_test
FOR EACH ROW EXECUTE FUNCTION public.sync_assignment_deliverable_amounts();
DO $$
DECLARE row billable_test%ROWTYPE;
BEGIN
  -- Run the same trigger against a minimal temporary row without production FKs.
  ALTER TABLE billable_test ALTER COLUMN campaign_header_id DROP NOT NULL;
  ALTER TABLE billable_test ALTER COLUMN campaign_line_id DROP NOT NULL;
  INSERT INTO billable_test(id,platform,deliverable_type,quantity,revenue_before_vat,
    usage_rights_amount,agency_fee_amount,agency_fee_percent,invoiced_amount,disputed_amount)
  VALUES(gen_random_uuid(),'instagram','instagram_reel',1,1000,100,165,15,200,10);
  SELECT * INTO STRICT row FROM billable_test;
  IF row.billable_amount<>1265 OR row.remaining_amount<>1055 THEN RAISE EXCEPTION 'Fees/UR omitted'; END IF;
  UPDATE billable_test SET revenue_before_vat=100,usage_rights_amount=0,agency_fee_amount=15;
  SELECT * INTO STRICT row FROM billable_test;
  IF row.billable_amount<>115 OR row.remaining_amount<>0 THEN RAISE EXCEPTION 'Reduction retained old amount'; END IF;
  UPDATE billable_test SET revenue_before_vat=0,agency_fee_amount=0;
  IF EXISTS(SELECT 1 FROM billable_test WHERE billable_amount<>0 OR remaining_amount<>0) THEN RAISE EXCEPTION 'Zero price retained old amount'; END IF;
  RAISE NOTICE 'PASS full client amount, fees, usage rights, deductions, decreases and zero';
END $$;
ROLLBACK;
