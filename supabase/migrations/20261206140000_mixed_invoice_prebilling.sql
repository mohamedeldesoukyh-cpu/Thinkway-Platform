BEGIN;
-- The first invoice JV contains receivable, VAT, achieved revenue and deferred
-- revenue together. Reposting retains classification and JV number, with corrected amounts.
CREATE TABLE tw_accounting_invoice_bases(
 journal_id uuid PRIMARY KEY REFERENCES tw_accounting_journals(id),
 invoice_id uuid UNIQUE NOT NULL REFERENCES invoices(id),company_id uuid NOT NULL REFERENCES tw_accounting_companies(id),
 original_plan jsonb NOT NULL,current_plan jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE tw_accounting_invoice_basis_lines(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),journal_id uuid NOT NULL REFERENCES tw_accounting_invoice_bases(journal_id),
 assignment_id uuid REFERENCES campaign_lines(id),component text NOT NULL,revenue_account text NOT NULL,deferred boolean NOT NULL,
 original_amount numeric NOT NULL,original_native numeric NOT NULL,current_amount numeric NOT NULL,current_native numeric NOT NULL,
 UNIQUE(journal_id,assignment_id,component)
);
CREATE TABLE tw_accounting_invoice_basis_movements(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),source_journal_id uuid NOT NULL REFERENCES tw_accounting_invoice_bases(journal_id),
 basis_line_id uuid REFERENCES tw_accounting_invoice_basis_lines(id),journal_id uuid NOT NULL REFERENCES tw_accounting_journals(id),
 kind text NOT NULL CHECK(kind IN('adjustment','recognition')),amount numeric NOT NULL,foreign_amount numeric NOT NULL,
 request_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),created_by uuid DEFAULT auth.uid(),
 UNIQUE(basis_line_id,kind,request_id)
);
DO $$ DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['tw_accounting_invoice_bases','tw_accounting_invoice_basis_lines','tw_accounting_invoice_basis_movements'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC,anon,authenticated,service_role',t);
  EXECUTE format('GRANT SELECT ON %I TO authenticated',t);
  EXECUTE format('CREATE POLICY accounting_read ON %I FOR SELECT TO authenticated USING(coalesce((tw_module_access()->>''accounting'')::boolean,false))',t);
  EXECUTE format('CREATE TRIGGER accounting_basis_audit AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION tw_accounting_audit_change()',t);
 END LOOP;
END $$;

CREATE FUNCTION tw_accounting_mixed_invoice_plan(p_invoice uuid,p_company uuid,p_plan jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb:=jsonb_build_array(p_plan->'lines'->0);k text;idx integer:=0;line jsonb;r record;parts jsonb;
 v numeric;rev numeric;ur numeric;af numeric;w numeric;u numeric;amount numeric;running numeric;prior numeric;local_amount numeric;total numeric;
 source uuid;frozen record;deferred boolean;revenue text;
BEGIN
 IF p_plan->>'mixedPrebilling'='true' THEN RETURN p_plan;END IF;
 SELECT journal_id INTO source FROM tw_accounting_invoice_submissions WHERE invoice_id=p_invoice AND company_id=p_company;
 -- Existing legacy invoices keep their audited reclassification chain.
 IF source IS NOT NULL AND NOT EXISTS(SELECT 1 FROM tw_accounting_invoice_bases WHERE journal_id=source) THEN RETURN p_plan;END IF;
 IF NOT EXISTS(SELECT 1 FROM invoice_line_items WHERE invoice_id=p_invoice) THEN RETURN p_plan;END IF;
 FOREACH k IN ARRAY ARRAY['assignment_revenue','usage_rights_revenue','agency_fee'] LOOP
  total:=(p_plan->'components'->>k)::numeric;IF total=0 THEN CONTINUE;END IF;
  idx:=idx+1;line:=p_plan->'lines'->idx;running:=0;prior:=0;
  FOR r IN SELECT i.*,c.document_number FROM invoice_line_items i LEFT JOIN campaign_lines c ON c.id=i.campaign_line_id WHERE i.invoice_id=p_invoice ORDER BY i.sort_order,i.id LOOP
   v:=round(coalesce(r.revenue_before_vat,0),2);parts:=r.metadata->'accounting_components';
   IF parts IS NULL THEN rev:=v;ur:=0;af:=0;
   ELSE
    rev:=coalesce((parts->>'assignment_revenue')::numeric,0);ur:=coalesce((parts->>'usage_rights_revenue')::numeric,0);af:=coalesce((parts->>'agency_fee')::numeric,0);w:=rev+ur+af;
    IF least(rev,ur,af)<0 OR w<=0 THEN RAISE EXCEPTION 'Invalid saved invoice component breakdown';END IF;
    u:=round(v*(rev+ur)/w,2);rev:=round(v*rev/w,2);ur:=u-rev;af:=v-u;
   END IF;
   amount:=CASE k WHEN 'assignment_revenue' THEN rev WHEN 'usage_rights_revenue' THEN ur ELSE af END;
   IF amount=0 THEN CONTINUE;END IF;
   running:=running+amount;local_amount:=round((line->>'credit')::numeric*running/total,2)-prior;prior:=prior+local_amount;
   SELECT * INTO frozen FROM tw_accounting_invoice_basis_lines WHERE journal_id=source AND assignment_id IS NOT DISTINCT FROM r.campaign_line_id AND component=k LIMIT 1;
   deferred:=coalesce(frozen.deferred,r.campaign_line_id IS NOT NULL AND tw_accounting_assignment_achievement(r.campaign_line_id)=0);
   revenue:=coalesce(frozen.revenue_account,line->>'account');
   IF deferred AND NOT EXISTS(SELECT 1 FROM tw_accounting_accounts WHERE company_id=p_company AND code='221001' AND active AND account_type='Liability') THEN RAISE EXCEPTION 'Configure the prebilling account 221001';END IF;
   result:=result||jsonb_build_array(line||jsonb_build_object('account',CASE WHEN deferred THEN '221001' ELSE revenue END,
    'description',concat_ws(' / ',r.document_number,CASE WHEN deferred THEN 'Prebilling' ELSE 'Achieved revenue' END,line->>'description'),
    'credit',local_amount::text,'foreignCredit',amount::text,'clientId',(SELECT client_id FROM invoices WHERE id=p_invoice),'auxiliaryId',CASE WHEN deferred THEN NULL ELSE line->>'auxiliaryId' END,'assignment',r.campaign_line_id,'component',k,'revenueAccount',revenue,'deferred',deferred));
  END LOOP;
  IF running<>total THEN RAISE EXCEPTION 'Invoice line totals must reconcile before posting';END IF;
 END LOOP;
 FOR line IN SELECT value FROM jsonb_array_elements(p_plan->'lines') WITH ORDINALITY WHERE ordinality>idx+1 LOOP result:=result||jsonb_build_array(line);END LOOP;
 -- Consolidate invoice deliverables into one amount per assignment/account.
 WITH groups AS (
  SELECT min(n) position,(jsonb_agg(x ORDER BY n)->0) template,sum((x->>'credit')::numeric) credit,sum((x->>'foreignCredit')::numeric) native
  FROM jsonb_array_elements(result) WITH ORDINALITY items(x,n)
  GROUP BY CASE WHEN x->>'assignment' IS NULL THEN 'row:'||n ELSE concat_ws(':',x->>'assignment',x->>'account',x->>'component') END
 ) SELECT jsonb_agg(template||jsonb_build_object('credit',credit::text,'foreignCredit',native::text,'description',coalesce((
  SELECT concat_ws(' / ',a.document_number,regexp_replace(a.name,'[[:space:]]*[·•][[:space:]]*Option[[:space:]]+[0-9]+','','gi'),
   (SELECT string_agg(code,', ' ORDER BY code) FROM (SELECT DISTINCT CASE lower(d.platform) WHEN 'instagram' THEN 'IG' WHEN 'ig' THEN 'IG' WHEN 'tiktok' THEN 'TT' WHEN 'tt' THEN 'TT' WHEN 'facebook' THEN 'FB' WHEN 'fb' THEN 'FB' WHEN 'youtube' THEN 'YT' WHEN 'yt' THEN 'YT' ELSE upper(d.platform) END code FROM assignment_deliverables d WHERE d.campaign_line_id=a.id) platforms),
   CASE WHEN template->>'deferred'='true' THEN 'Prebilling' ELSE 'Achieved revenue' END)
  FROM campaign_lines a WHERE a.id=(template->>'assignment')::uuid),template->>'description')) ORDER BY position) INTO result FROM groups;
 RETURN jsonb_set(p_plan,'{lines}',result)||'{"mixedPrebilling":true}';
END $$;
REVOKE ALL ON FUNCTION tw_accounting_mixed_invoice_plan(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION tw_accounting_capture_invoice_basis(p_invoice uuid,p_company uuid,p_journal uuid,p_plan jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF p_plan->>'mixedPrebilling'<>'true' THEN RETURN;END IF;
 IF EXISTS(SELECT 1 FROM tw_accounting_invoice_bases WHERE journal_id=p_journal) THEN PERFORM tw_accounting_resume_invoice_basis(p_journal,p_plan);RETURN;END IF;
 INSERT INTO tw_accounting_invoice_bases(journal_id,invoice_id,company_id,original_plan,current_plan) VALUES(p_journal,p_invoice,p_company,p_plan,p_plan) ON CONFLICT DO NOTHING;
 INSERT INTO tw_accounting_invoice_basis_lines(journal_id,assignment_id,component,revenue_account,deferred,original_amount,original_native,current_amount,current_native)
 SELECT p_journal,(x->>'assignment')::uuid,x->>'component',x->>'revenueAccount',(x->>'deferred')::boolean,sum((x->>'credit')::numeric),sum((x->>'foreignCredit')::numeric),sum((x->>'credit')::numeric),sum((x->>'foreignCredit')::numeric)
 FROM jsonb_array_elements(p_plan->'lines') x WHERE x->>'component' IS NOT NULL
 GROUP BY x->>'assignment',x->>'component',x->>'revenueAccount',x->>'deferred';
END $$;
REVOKE ALL ON FUNCTION tw_accounting_capture_invoice_basis(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION tw_accounting_native_achievement(p_id uuid,p_amount numeric,p_date date,p_request uuid,p_total numeric,p_recognized numeric,p_achieved numeric,p_automatic boolean DEFAULT false) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_variable
DECLARE b tw_accounting_invoice_basis_lines%ROWTYPE;src tw_accounting_journals%ROWTYPE;t record;recognized numeric;recognized_local numeric;achieved numeric;local_amount numeric;jid uuid;template jsonb;customer uuid;code text;n integer;
BEGIN
 IF NOT tw_accounting_can_manage() THEN RAISE EXCEPTION 'Accounting management and verified MFA required' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT b FROM tw_accounting_invoice_basis_lines WHERE id=p_id FOR UPDATE;
 SELECT * INTO STRICT src FROM tw_accounting_journals WHERE id=b.journal_id FOR UPDATE;
 SELECT journal_id INTO jid FROM tw_accounting_invoice_basis_movements WHERE basis_line_id=p_id AND kind='recognition' AND request_id=p_request;
 IF jid IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM tw_accounting_invoice_basis_movements m JOIN tw_accounting_journals j ON j.id=m.journal_id WHERE m.basis_line_id=p_id AND m.journal_id=jid AND m.foreign_amount=p_amount AND j.entry_date=p_date) THEN RAISE EXCEPTION 'Request already used with another amount or date';END IF;
  RETURN jid;
 END IF;
 IF NOT b.deferred OR src.status<>'posted' OR src.control_locked OR EXISTS(SELECT 1 FROM tw_accounting_invoice_basis_movements m JOIN tw_accounting_journals j ON j.id=m.journal_id WHERE m.source_journal_id=src.id AND j.status<>'posted') THEN RAISE EXCEPTION 'Repost the source invoice before recording achievement';END IF;
 SELECT coalesce(sum(foreign_amount),0),coalesce(sum(amount),0) INTO recognized,recognized_local FROM tw_accounting_invoice_basis_movements WHERE basis_line_id=p_id AND kind='recognition';
 achieved:=b.current_native*tw_accounting_assignment_achievement(b.assignment_id);
 IF NOT p_automatic AND (b.current_native,recognized,achieved) IS DISTINCT FROM (p_total,p_recognized,p_achieved) THEN RAISE EXCEPTION 'Live status or prebilling changed. Refresh before posting.' USING ERRCODE='40001';END IF;
 IF p_request IS NULL OR p_date IS NULL OR p_date<src.entry_date OR p_date>(now() AT TIME ZONE 'Africa/Cairo')::date OR p_amount IS NULL OR p_amount<>round(p_amount,2) OR (NOT p_automatic AND (p_amount<=0 OR p_amount>greatest(0,achieved-recognized))) THEN RAISE EXCEPTION 'Choose a valid date and an amount within the available achievement';END IF;
 local_amount:=CASE WHEN b.current_native=0 THEN -recognized_local ELSE round(b.current_amount*(recognized+p_amount)/b.current_native,2)-recognized_local END;
 IF p_amount=0 AND local_amount=0 THEN RETURN NULL;END IF;
 SELECT to_jsonb(l) INTO template FROM tw_accounting_journal_lines l WHERE journal_id=src.id AND line_number=1;
 jid:=gen_random_uuid();
 INSERT INTO tw_accounting_journals(id,company_id,entry_date,activation_date,reference,memo,automatic_source,created_by,transaction_currency,exchange_rate,exchange_rate_date,posting_mapping)
 VALUES(jid,src.company_id,p_date,p_date,src.reference||' / achievement','Achieved assignment / prebilling to revenue','invoice_prebilling_achievement',auth.uid(),src.transaction_currency,src.exchange_rate,src.exchange_rate_date,jsonb_build_object('sourceJournal',src.id,'basisLine',b.id));
 FOR n IN 1..2 LOOP
  code:=CASE n WHEN 1 THEN '221001' ELSE b.revenue_account END;
  INSERT INTO tw_accounting_journal_lines SELECT (jsonb_populate_record(NULL::tw_accounting_journal_lines,template||jsonb_build_object('journal_id',jid,'line_number',n,'account_code',code,'account_name',(SELECT name FROM tw_accounting_accounts WHERE company_id=src.company_id AND tw_accounting_accounts.code=code),'description','Achieved assignment / prebilling to revenue','entered_side',NULL,'entered_amount',NULL,'auxiliary_id',NULL,
   'debit',CASE n WHEN 1 THEN greatest(local_amount,0) ELSE greatest(-local_amount,0) END,'credit',CASE n WHEN 1 THEN greatest(-local_amount,0) ELSE greatest(local_amount,0) END,
   'foreign_debit',CASE n WHEN 1 THEN greatest(p_amount,0) ELSE greatest(-p_amount,0) END,'foreign_credit',CASE n WHEN 1 THEN greatest(-p_amount,0) ELSE greatest(p_amount,0) END))).*;
 END LOOP;
 PERFORM tw_accounting_finish_receipt_journal(jid);
 INSERT INTO tw_accounting_invoice_basis_movements(source_journal_id,basis_line_id,journal_id,kind,amount,foreign_amount,request_id) VALUES(src.id,b.id,jid,'recognition',local_amount,p_amount,p_request);
 RETURN jid;
END $$;
REVOKE ALL ON FUNCTION tw_accounting_native_achievement(uuid,numeric,date,uuid,numeric,numeric,numeric,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION tw_accounting_pause_invoice_basis(p_source uuid,p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j record;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_invoice_bases WHERE journal_id=p_source) THEN RETURN;END IF;
 IF NOT tw_accounting_can_manage() THEN RAISE EXCEPTION 'Accounting management required' USING ERRCODE='42501';END IF;
 PERFORM set_config('tw.invoice_basis_source',p_source::text,true);
 FOR j IN SELECT DISTINCT sj.* FROM tw_accounting_invoice_basis_movements m JOIN tw_accounting_journals sj ON sj.id=m.journal_id WHERE m.source_journal_id=p_source ORDER BY sj.id LOOP
  IF j.control_locked OR j.status<>'posted' OR EXISTS(SELECT 1 FROM tw_accounting_journals WHERE reversal_of=j.id) THEN RAISE EXCEPTION 'Resolve lock or reversal on linked JV %',j.voucher_number;END IF;
  IF NOT EXISTS(SELECT 1 FROM tw_accounting_years y JOIN tw_accounting_periods p ON p.year_id=y.id WHERE y.company_id=j.company_id AND j.entry_date BETWEEN p.start_date AND p.end_date AND NOT p.is_closed) THEN RAISE EXCEPTION 'Reopen the period for linked JV %',j.voucher_number;END IF;
  UPDATE tw_accounting_journals SET status='pending',unposted_at=now(),unposted_by=auth.uid(),unpost_reason=p_reason,version=version+1 WHERE id=j.id;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION tw_accounting_pause_invoice_basis(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE tw_accounting_journals DROP CONSTRAINT tw_pending_source;
ALTER TABLE tw_accounting_journals ADD CONSTRAINT tw_pending_source CHECK(status<>'pending' OR source_invoice_id IS NOT NULL AND reversal_of IS NULL OR resume_status IS NOT NULL OR automatic_source IN('cost_invoice','cost_adjustment','media_client_credit_note','media_vendor_credit_note','media_client_debit_note','media_vendor_debit_note','campaign_deferral','campaign_deferral_release','campaign_deferral_adjustment','invoice_prebilling_correction','invoice_basis_adjustment','invoice_prebilling_achievement'));
CREATE FUNCTION tw_accounting_resume_invoice_basis(p_source uuid,p_plan jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_column
DECLARE r record;b record;d numeric;recognized numeric;today date:=(now() AT TIME ZONE 'Africa/Cairo')::date;
BEGIN
 IF NOT tw_accounting_can_manage() THEN RAISE EXCEPTION 'Accounting management required' USING ERRCODE='42501';END IF;
 FOR r IN SELECT DISTINCT j.* FROM tw_accounting_invoice_basis_movements m JOIN tw_accounting_journals j ON j.id=m.journal_id WHERE m.source_journal_id=p_source ORDER BY j.id LOOP
  IF r.status<>'pending' OR r.control_locked OR EXISTS(SELECT 1 FROM tw_accounting_journals WHERE reversal_of=r.id) THEN RAISE EXCEPTION 'Resolve pending state or lock on JV %',r.voucher_number;END IF;
  IF NOT EXISTS(SELECT 1 FROM tw_accounting_years y JOIN tw_accounting_periods p ON p.year_id=y.id WHERE y.company_id=r.company_id AND r.entry_date BETWEEN p.start_date AND p.end_date AND NOT p.is_closed) THEN RAISE EXCEPTION 'Reopen the period for JV %',r.voucher_number;END IF;
 END LOOP;
 PERFORM set_config('tw.invoice_basis_source',p_source::text,true);
 UPDATE tw_accounting_journals SET status='posted',posted_by=auth.uid(),posted_at=now(),version=version+1 WHERE id IN(SELECT journal_id FROM tw_accounting_invoice_basis_movements WHERE source_journal_id=p_source);
 FOR r IN SELECT (x->>'assignment')::uuid assignment,x->>'component' component,x->>'revenueAccount' revenue,(x->>'deferred')::boolean deferred,sum((x->>'credit')::numeric) amount,sum((x->>'foreignCredit')::numeric) native
 FROM jsonb_array_elements(p_plan->'lines') x WHERE x->>'component' IS NOT NULL GROUP BY x->>'assignment',x->>'component',x->>'revenueAccount',x->>'deferred' LOOP
  SELECT * INTO b FROM tw_accounting_invoice_basis_lines WHERE journal_id=p_source AND assignment_id IS NOT DISTINCT FROM r.assignment AND component=r.component;
  IF NOT FOUND THEN
   INSERT INTO tw_accounting_invoice_basis_lines(journal_id,assignment_id,component,revenue_account,deferred,original_amount,original_native,current_amount,current_native) VALUES(p_source,r.assignment,r.component,r.revenue,r.deferred,0,0,r.amount,r.native);
  ELSE UPDATE tw_accounting_invoice_basis_lines SET current_amount=r.amount,current_native=r.native WHERE id=b.id;END IF;
 END LOOP;
 UPDATE tw_accounting_invoice_basis_lines b SET current_amount=0,current_native=0 WHERE journal_id=p_source AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_plan->'lines') x WHERE (x->>'assignment')::uuid IS NOT DISTINCT FROM b.assignment_id AND x->>'component'=b.component);
 UPDATE tw_accounting_invoice_bases SET current_plan=p_plan WHERE journal_id=p_source;
 FOR b IN SELECT * FROM tw_accounting_invoice_basis_lines WHERE journal_id=p_source AND deferred ORDER BY id LOOP
  SELECT coalesce(sum(foreign_amount),0) INTO recognized FROM tw_accounting_invoice_basis_movements WHERE basis_line_id=b.id AND kind='recognition';
  d:=b.current_native*tw_accounting_assignment_achievement(b.assignment_id)-recognized;
  IF d<>0 THEN PERFORM tw_accounting_native_achievement(b.id,d,today,gen_random_uuid(),NULL,NULL,NULL,true);END IF;
 END LOOP;

END $$;
REVOKE ALL ON FUNCTION tw_accounting_resume_invoice_basis(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION tw_accounting_invoice_basis_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status AND OLD.status='posted' AND EXISTS(SELECT 1 FROM tw_accounting_invoice_basis_movements WHERE journal_id=OLD.id) THEN
  IF NEW.status<>'pending' OR NOT tw_accounting_can_manage() OR NOT EXISTS(SELECT 1 FROM tw_accounting_invoice_basis_movements WHERE journal_id=OLD.id AND source_journal_id::text=current_setting('tw.invoice_basis_source',true)) THEN RAISE EXCEPTION 'Unpost the source invoice to correct its linked achievement and adjustment JVs together';END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION tw_accounting_invoice_basis_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER accounting_invoice_basis_guard BEFORE UPDATE OF status ON tw_accounting_journals FOR EACH ROW EXECUTE FUNCTION tw_accounting_invoice_basis_guard();

DO $$ DECLARE b text;needle text;BEGIN
 b:=pg_get_functiondef('tw_accounting_invoice_mapping_preview(uuid,uuid,text,text,text)'::regprocedure);
 -- Wrap the established preview, including FX and accrual checks, so expected
 -- previews and the writer compare the same mixed account classification.
 EXECUTE replace(b,'tw_accounting_invoice_mapping_preview(', 'tw_accounting_invoice_mapping_preview_before_mixed(');
 EXECUTE $s$CREATE OR REPLACE FUNCTION tw_accounting_invoice_mapping_preview(p_invoice uuid,p_company uuid,p_receivable text,p_revenue text,p_vat text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $f$
 SELECT tw_accounting_mixed_invoice_plan(p_invoice,p_company,tw_accounting_invoice_mapping_preview_before_mixed(p_invoice,p_company,p_receivable,p_revenue,p_vat));
 $f$ $s$;
 b:=pg_get_functiondef('tw_accounting_prebilling_invoice_plan(uuid,jsonb)'::regprocedure);
 b:=replace(b,'BEGIN',E'BEGIN\n IF p_plan->>''mixedPrebilling''=''true'' THEN RETURN p_plan;END IF;');EXECUTE b;
 b:=pg_get_functiondef('tw_accounting_post_mapped_invoice(uuid,uuid,integer,date,text,text,text,numeric,jsonb,jsonb)'::regprocedure);
 needle:='PERFORM tw_accounting_restore_invoice_prebilling(p_invoice,p_company,jid);';
 IF strpos(b,needle)=0 THEN RAISE EXCEPTION 'Invoice restore hook changed';END IF;
 b:=replace(b,needle,'IF plan->>''mixedPrebilling''=''true'' THEN PERFORM tw_accounting_capture_invoice_basis(p_invoice,p_company,jid,plan);ELSE '||needle||' END IF;');EXECUTE b;
 b:=pg_get_functiondef('tw_accounting_pause_deferrals(uuid,text)'::regprocedure);
 b:=replace(b,'BEGIN',E'BEGIN\n PERFORM tw_accounting_pause_invoice_basis(p_journal,p_reason);');EXECUTE b;
END $$;
REVOKE ALL ON FUNCTION tw_accounting_invoice_mapping_preview_before_mixed(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
