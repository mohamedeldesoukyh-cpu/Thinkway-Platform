-- Authorized maintenance. Back up the company's accounts and mappings first.
-- Supply -v company=<verified company UUID>. Does not post or alter any journal.
BEGIN;
SELECT set_config('thinkway.repair_company', :'company', true);
DO $$
DECLARE c uuid := current_setting('thinkway.repair_company')::uuid;
        old_account tw_accounting_accounts%ROWTYPE;
        target tw_accounting_accounts%ROWTYPE;
        mapped text;
BEGIN
  PERFORM 1 FROM tw_accounting_companies WHERE id=c FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Company not found'; END IF;
  SELECT account_code INTO mapped FROM tw_accounting_mappings WHERE company_id=c AND key='output_vat';
  IF mapped IS NOT NULL AND mapped NOT IN ('231001','231002') THEN
    RAISE EXCEPTION 'Custom Output VAT mapping requires review';
  END IF;
  SELECT * INTO STRICT old_account FROM tw_accounting_accounts WHERE company_id=c AND code='231001';
  IF mapped IS DISTINCT FROM '231002' AND
     (old_account.kind,old_account.subledger,old_account.account_type,old_account.normal_balance,old_account.active)
       IS NOT DISTINCT FROM ('Control','Customer','Liability','Credit',true) THEN
    RAISE NOTICE 'Existing Output VAT account already meets the required configuration';
    RETURN;
  END IF;
  IF (old_account.kind,old_account.account_type,old_account.normal_balance) IS DISTINCT FROM ('Posting','Liability','Credit') THEN
    RAISE EXCEPTION 'Unexpected legacy VAT account; review before repair';
  END IF;
  SELECT * INTO target FROM tw_accounting_accounts WHERE company_id=c AND code='231002';
  IF FOUND THEN
    IF (target.name,target.kind,target.subledger,target.account_type,target.normal_balance,target.parent_code,target.active)
       IS DISTINCT FROM ('Output VAT - Customer control','Control','Customer','Liability','Credit',old_account.parent_code,true)
       OR target.client_id IS NOT NULL OR target.vendor_id IS NOT NULL OR target.has_auxiliary THEN
      RAISE EXCEPTION '231002 is already in use with a different purpose';
    END IF;
  ELSE
    INSERT INTO tw_accounting_accounts(company_id,code,name,parent_code,account_type,normal_balance,kind,subledger)
    VALUES(c,'231002','Output VAT - Customer control',old_account.parent_code,'Liability','Credit','Control','Customer');
  END IF;
  INSERT INTO tw_accounting_mappings(company_id,key,account_code,auxiliary_id)
  VALUES(c,'output_vat','231002',NULL)
  ON CONFLICT(company_id,key) DO UPDATE SET account_code=excluded.account_code,auxiliary_id=NULL,
    version=tw_accounting_mappings.version+1
  WHERE tw_accounting_mappings.account_code IS DISTINCT FROM excluded.account_code OR tw_accounting_mappings.auxiliary_id IS NOT NULL;
END $$;
COMMIT;
