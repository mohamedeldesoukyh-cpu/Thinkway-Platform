BEGIN;
DO $$ DECLARE s text; n text; BEGIN
 s:=pg_get_functiondef('public.sync_assignment_cost_vat()'::regprocedure);
 n:=replace(s,'effective_rate numeric; total numeric;','effective_rate numeric; total numeric; native_fee numeric;');
 n:=replace(n,'total:=NEW.cost_before_vat+round(NEW.cost_before_vat*effective_rate/100,2);','native_fee:=CASE WHEN NEW.metadata->>''vendor_native_cost''=''true'' THEN coalesce(NEW.cost_received,NEW.cost_before_vat) ELSE NEW.cost_before_vat END; total:=native_fee+round(native_fee*effective_rate/100,2);');
 n:=replace(n,'fee=NEW.cost_before_vat,vat=effective_rate','fee=native_fee,vat=effective_rate');
 n:=replace(n,'SET cost_before_vat=NEW.cost_before_vat,cost_vat_percent=effective_rate,cost_vat_amount=round(NEW.cost_before_vat*effective_rate/100,2)','SET cost_before_vat=native_fee,cost_vat_percent=effective_rate,cost_vat_amount=round(native_fee*effective_rate/100,2)');
 IF s=n OR position('native_fee:=CASE' in n)=0 THEN RAISE EXCEPTION 'Unexpected VAT function; migration aborted'; END IF;
 EXECUTE n;
END $$;
COMMIT;
