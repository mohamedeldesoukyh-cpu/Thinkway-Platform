BEGIN;
CREATE TABLE public.tw_accounting_deferral_movements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 deferral_id uuid NOT NULL REFERENCES tw_accounting_live_deferrals(id),
 company_id uuid NOT NULL REFERENCES tw_accounting_companies(id),
 journal_id uuid NOT NULL REFERENCES tw_accounting_journals(id),
 kind text NOT NULL CHECK(kind IN('basis_adjustment','recognition')),
 amount numeric(20,2) NOT NULL,foreign_amount numeric(20,2) NOT NULL,
 request_id uuid NOT NULL,created_by uuid REFERENCES profiles(id),created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(deferral_id,kind,request_id)
);
ALTER TABLE tw_accounting_deferral_movements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tw_accounting_deferral_movements FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON tw_accounting_deferral_movements TO authenticated;
CREATE POLICY accounting_deferral_movement_read ON tw_accounting_deferral_movements FOR SELECT TO authenticated USING(coalesce((tw_module_access()->>'accounting')::boolean,false));
CREATE TRIGGER accounting_deferral_movement_audit AFTER INSERT OR UPDATE OR DELETE ON tw_accounting_deferral_movements FOR EACH ROW EXECUTE FUNCTION tw_accounting_audit_change();
-- Import existing full releases as history, without changing any journal.
INSERT INTO tw_accounting_deferral_movements(deferral_id,company_id,journal_id,kind,amount,foreign_amount,request_id,created_by)
 SELECT d.id,d.company_id,d.release_journal_id,'recognition',l.debit+l.credit,l.foreign_debit+l.foreign_credit,d.release_journal_id,d.created_by
 FROM tw_accounting_live_deferrals d JOIN tw_accounting_journal_lines l ON l.journal_id=d.journal_id AND l.line_number=d.pnl_line_number
 WHERE d.release_journal_id IS NOT NULL;

-- Achievement is per assignment line: all ads within one live line qualify together.
CREATE FUNCTION public.tw_accounting_assignment_achievement(p_line uuid) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce((SELECT CASE WHEN a.status::text<>'cancelled'
 AND coalesce(a.metadata->>'went_live','true')<>'false'
 AND nullif(a.metadata->>'went_live_date','')::date<=(now() AT TIME ZONE 'Africa/Cairo')::date
 THEN 1 ELSE 0 END FROM campaign_lines a WHERE a.id=p_line),0);
$$;
REVOKE ALL ON FUNCTION tw_accounting_assignment_achievement(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.tw_accounting_deferral_totals(p_id uuid)
RETURNS TABLE(total numeric,native numeric,recognized numeric,recognized_native numeric,achieved numeric,currency text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT l.debit+l.credit+coalesce(sum(m.amount) FILTER(WHERE m.kind='basis_adjustment'),0),
  l.foreign_debit+l.foreign_credit+coalesce(sum(m.foreign_amount) FILTER(WHERE m.kind='basis_adjustment'),0),
  coalesce(sum(m.amount) FILTER(WHERE m.kind='recognition'),0),coalesce(sum(m.foreign_amount) FILTER(WHERE m.kind='recognition'),0),
  tw_accounting_assignment_achievement(d.assignment_id),coalesce(l.line_currency,c.base_currency)
 FROM tw_accounting_live_deferrals d JOIN tw_accounting_journal_lines l ON l.journal_id=d.journal_id AND l.line_number=d.pnl_line_number
 JOIN tw_accounting_companies c ON c.id=d.company_id LEFT JOIN tw_accounting_deferral_movements m ON m.deferral_id=d.id
 WHERE d.id=p_id GROUP BY d.id,l.debit,l.credit,l.foreign_debit,l.foreign_credit,l.line_currency,c.base_currency;
$$;
REVOKE ALL ON FUNCTION tw_accounting_deferral_totals(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.tw_accounting_deferral_movement(p_id uuid,p_kind text,p_amount numeric,p_native numeric,p_date date,p_request uuid,p_reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d tw_accounting_live_deferrals%ROWTYPE;jid uuid;src record;n integer:=0;template jsonb;flip boolean;
BEGIN
 IF NOT tw_accounting_can_manage() THEN RAISE EXCEPTION 'Accounting management and verified MFA required' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT d FROM tw_accounting_live_deferrals WHERE id=p_id FOR UPDATE;
 SELECT journal_id INTO jid FROM tw_accounting_deferral_movements WHERE deferral_id=p_id AND kind=p_kind AND request_id=p_request;
 IF jid IS NOT NULL THEN RETURN jid;END IF;
 IF p_kind NOT IN('basis_adjustment','recognition') OR p_amount IS NULL OR p_native IS NULL OR (p_amount=0 AND p_native=0) OR (p_amount<>0 AND p_native<>0 AND sign(p_amount)<>sign(p_native)) OR p_request IS NULL THEN RAISE EXCEPTION 'Invalid prebilling movement';END IF;
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_journals WHERE id=d.journal_id AND status='posted' AND NOT control_locked) THEN RAISE EXCEPTION 'Repost the original prebilling JV before recording achievement';END IF;
 IF p_date<(SELECT entry_date FROM tw_accounting_journals WHERE id=d.journal_id) OR p_date>(now() AT TIME ZONE 'Africa/Cairo')::date THEN RAISE EXCEPTION 'Choose a date from the original prebilling date through today';END IF;
 jid:=gen_random_uuid();
 INSERT INTO tw_accounting_journals(id,company_id,entry_date,activation_date,reference,memo,automatic_source,created_by,transaction_currency,exchange_rate,exchange_rate_date,posting_mapping)
 SELECT jid,d.company_id,p_date,p_date,a.document_number||' / '||p_kind,p_reason,CASE WHEN p_kind='recognition' THEN 'campaign_deferral_release' ELSE 'campaign_deferral_adjustment' END,auth.uid(),c.base_currency,1,p_date,
  jsonb_build_object('deferral',d.id,'deferralJournal',d.journal_id,'assignment',d.assignment_id,'kind',p_kind,'request',p_request,'vatUnchanged',true)
 FROM campaign_lines a JOIN tw_accounting_companies c ON c.id=d.company_id WHERE a.id=d.assignment_id;
 flip:=(p_kind='recognition')<>(coalesce(nullif(p_amount,0),p_native)<0);
 FOR src IN SELECT * FROM tw_accounting_journal_lines WHERE journal_id=d.journal_id AND line_number IN(d.pnl_line_number,d.counter_line_number) ORDER BY line_number LOOP
  n:=n+1;template:=to_jsonb(src)||jsonb_build_object('journal_id',jid,'line_number',n,'entered_side',NULL,'entered_amount',NULL,'description',left(p_reason,500),
   'debit',CASE WHEN (src.debit>0)<>flip THEN abs(p_amount) ELSE 0 END,'credit',CASE WHEN (src.credit>0)<>flip THEN abs(p_amount) ELSE 0 END,
   'foreign_debit',CASE WHEN (src.debit>0)<>flip THEN abs(p_native) ELSE 0 END,'foreign_credit',CASE WHEN (src.credit>0)<>flip THEN abs(p_native) ELSE 0 END);
  INSERT INTO tw_accounting_journal_lines SELECT (jsonb_populate_record(NULL::tw_accounting_journal_lines,template)).*;
 END LOOP;
 INSERT INTO tw_accounting_deferral_movements(deferral_id,company_id,journal_id,kind,amount,foreign_amount,request_id,created_by)
 VALUES(d.id,d.company_id,jid,p_kind,p_amount,p_native,p_request,auth.uid());
 PERFORM tw_accounting_finish_receipt_journal(jid);RETURN jid;
END $$;
REVOKE ALL ON FUNCTION tw_accounting_deferral_movement(uuid,text,numeric,numeric,date,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.tw_accounting_recognize_prebilling(p_company uuid,p_id uuid,p_amount numeric,p_date date,p_request uuid,p_expected_total numeric,p_expected_recognized numeric,p_expected_achieved numeric) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d tw_accounting_live_deferrals%ROWTYPE;t record;available numeric;amount numeric;jid uuid;
BEGIN
 IF NOT tw_accounting_can_manage() THEN RAISE EXCEPTION 'Accounting management and verified MFA required' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM tw_accounting_companies WHERE id=p_company FOR UPDATE;
 SELECT * INTO STRICT d FROM tw_accounting_live_deferrals WHERE id=p_id AND company_id=p_company FOR UPDATE;
 SELECT journal_id INTO jid FROM tw_accounting_deferral_movements WHERE deferral_id=p_id AND kind='recognition' AND request_id=p_request;
 IF jid IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM tw_accounting_deferral_movements m JOIN tw_accounting_journals j ON j.id=m.journal_id WHERE m.journal_id=jid AND m.deferral_id=p_id AND m.foreign_amount=p_amount AND j.entry_date=p_date) THEN RAISE EXCEPTION 'Posting request already used with different amount or date';END IF;
  RETURN jid;
 END IF;
 IF p_date IS NULL OR p_request IS NULL THEN RAISE EXCEPTION 'Posting date and request required';END IF;
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_journal_lines l JOIN tw_accounting_accounts a ON a.company_id=l.company_id AND a.code=l.account_code WHERE l.journal_id=d.journal_id AND l.line_number=d.pnl_line_number AND a.account_type='Revenue') THEN RAISE EXCEPTION 'Only revenue prebilling is available here';END IF;
 SELECT * INTO STRICT t FROM tw_accounting_deferral_totals(p_id);
 IF (t.native,t.recognized_native,round(t.native*t.achieved,2)) IS DISTINCT FROM (p_expected_total,p_expected_recognized,p_expected_achieved) THEN RAISE EXCEPTION 'Prebilling or live ads changed. Refresh and review the available amount.' USING ERRCODE='40001';END IF;
 IF EXISTS(SELECT 1 FROM tw_accounting_pending_deferral_edits e WHERE e.deferral_id=p_id) OR EXISTS(SELECT 1 FROM tw_accounting_deferral_movements m JOIN tw_accounting_journals j ON j.id=m.journal_id WHERE m.deferral_id=p_id AND j.status<>'posted') THEN RAISE EXCEPTION 'Repost the pending source correction before recording achievement';END IF;
 available:=greatest(0,least(t.native,round(t.native*t.achieved,2))-t.recognized_native);
 IF p_amount IS NULL OR p_amount<>round(p_amount,2) OR p_amount<=0 OR p_amount>available THEN RAISE EXCEPTION 'Choose an amount above zero and no more than the available achieved amount';END IF;
 amount:=round(t.total*(t.recognized_native+p_amount)/nullif(t.native,0),2)-t.recognized;
 RETURN tw_accounting_deferral_movement(p_id,'recognition',amount,p_amount,p_date,p_request,'Recognize achieved ads / prebilling to revenue');
END $$;
REVOKE ALL ON FUNCTION tw_accounting_recognize_prebilling(uuid,uuid,numeric,date,uuid,numeric,numeric,numeric) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION tw_accounting_recognize_prebilling(uuid,uuid,numeric,date,uuid,numeric,numeric,numeric) TO authenticated;

-- New achievements wait for the explicit posting selection. Existing releases
-- remain intact, and unpost/repost still uses the ordinary source workflow.
CREATE OR REPLACE FUNCTION tw_accounting_release_live_deferral() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE live date;batch record;d record;l record;jid uuid;n integer;posting_date date;template jsonb;release_actor uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_live_deferrals WHERE EXISTS(SELECT 1 FROM tw_accounting_journal_lines pl JOIN tw_accounting_accounts ac ON ac.company_id=pl.company_id AND ac.code=pl.account_code WHERE pl.journal_id=tw_accounting_live_deferrals.journal_id AND pl.line_number=tw_accounting_live_deferrals.pnl_line_number AND ac.account_type='Expense') AND assignment_id=NEW.id) THEN RETURN NEW;END IF;
 IF EXISTS(SELECT 1 FROM tw_accounting_live_deferrals WHERE EXISTS(SELECT 1 FROM tw_accounting_journal_lines pl JOIN tw_accounting_accounts ac ON ac.company_id=pl.company_id AND ac.code=pl.account_code WHERE pl.journal_id=tw_accounting_live_deferrals.journal_id AND pl.line_number=tw_accounting_live_deferrals.pnl_line_number AND ac.account_type='Expense') AND assignment_id=NEW.id AND release_journal_id IS NOT NULL)
  AND ((NEW.metadata->>'went_live_date',NEW.metadata->>'went_live',NEW.status::text) IS DISTINCT FROM (OLD.metadata->>'went_live_date',OLD.metadata->>'went_live',OLD.status::text)) THEN
  IF NEW.status::text='cancelled' OR coalesce(NEW.metadata->>'went_live','true')='false' OR NEW.metadata->>'went_live_date' IS DISTINCT FROM OLD.metadata->>'went_live_date' THEN RAISE EXCEPTION 'This live date has released Accounting deferrals; review the linked JVs before changing it';END IF;
 END IF;
 IF NEW.status::text='cancelled' OR coalesce(NEW.metadata->>'went_live','true')='false' OR nullif(NEW.metadata->>'went_live_date','') IS NULL THEN RETURN NEW;END IF;
 live:=(NEW.metadata->>'went_live_date')::date;
 IF live>(now() AT TIME ZONE 'Africa/Cairo')::date THEN RAISE EXCEPTION 'A tracked deferral requires an actual went-live date, not a future date';END IF;
 FOR batch IN SELECT DISTINCT company_id,journal_id FROM tw_accounting_live_deferrals WHERE EXISTS(SELECT 1 FROM tw_accounting_journal_lines pl JOIN tw_accounting_accounts ac ON ac.company_id=pl.company_id AND ac.code=pl.account_code WHERE pl.journal_id=tw_accounting_live_deferrals.journal_id AND pl.line_number=tw_accounting_live_deferrals.pnl_line_number AND ac.account_type='Expense') AND assignment_id=NEW.id AND release_journal_id IS NULL ORDER BY company_id,journal_id LOOP
  PERFORM 1 FROM tw_accounting_companies WHERE id=batch.company_id FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM tw_accounting_live_deferrals WHERE EXISTS(SELECT 1 FROM tw_accounting_journal_lines pl JOIN tw_accounting_accounts ac ON ac.company_id=pl.company_id AND ac.code=pl.account_code WHERE pl.journal_id=tw_accounting_live_deferrals.journal_id AND pl.line_number=tw_accounting_live_deferrals.pnl_line_number AND ac.account_type='Expense') AND assignment_id=NEW.id AND journal_id=batch.journal_id AND release_journal_id IS NULL) THEN CONTINUE;END IF;
  SELECT greatest(live,entry_date),coalesce(auth.uid(),created_by) INTO posting_date,release_actor FROM tw_accounting_journals WHERE id=batch.journal_id AND status='posted';
  IF posting_date IS NULL THEN RAISE EXCEPTION 'The deferral JV must remain posted';END IF;
  jid:=gen_random_uuid();n:=0;
  INSERT INTO tw_accounting_journals(id,company_id,entry_date,activation_date,reference,memo,automatic_source,created_by,transaction_currency,exchange_rate,exchange_rate_date,posting_mapping)
  SELECT jid,id,posting_date,posting_date,NEW.document_number||' / release prebilling','Release prebilling / prepaid costs / '||NEW.document_number||' / live '||live,'campaign_deferral_release',release_actor,base_currency,1,posting_date,jsonb_build_object('deferralJournal',batch.journal_id,'assignment',NEW.id,'wentLiveDate',live,'vatUnchanged',true,'automaticRelease',auth.uid() IS NULL,'attributionBasis',CASE WHEN auth.uid() IS NULL THEN 'original_deferral_authorizer' ELSE 'authenticated_actor' END) FROM tw_accounting_companies WHERE id=batch.company_id;
  FOR d IN SELECT * FROM tw_accounting_live_deferrals WHERE EXISTS(SELECT 1 FROM tw_accounting_journal_lines pl JOIN tw_accounting_accounts ac ON ac.company_id=pl.company_id AND ac.code=pl.account_code WHERE pl.journal_id=tw_accounting_live_deferrals.journal_id AND pl.line_number=tw_accounting_live_deferrals.pnl_line_number AND ac.account_type='Expense') AND assignment_id=NEW.id AND journal_id=batch.journal_id AND release_journal_id IS NULL ORDER BY id FOR UPDATE LOOP
   FOR l IN SELECT * FROM tw_accounting_journal_lines WHERE journal_id=d.journal_id AND line_number IN(d.pnl_line_number,d.counter_line_number) ORDER BY line_number LOOP
    n:=n+1;template:=to_jsonb(l)||jsonb_build_object('journal_id',jid,'line_number',n,'description',left('Went live / release deferral / '||NEW.document_number||' / '||NEW.name,500),'debit',l.credit,'credit',l.debit,'foreign_debit',l.foreign_credit,'foreign_credit',l.foreign_debit);
    INSERT INTO tw_accounting_journal_lines SELECT (jsonb_populate_record(NULL::tw_accounting_journal_lines,template)).*;
   END LOOP;
   UPDATE tw_accounting_live_deferrals SET release_journal_id=jid,live_date=live WHERE id=d.id;
   INSERT INTO tw_accounting_deferral_movements(deferral_id,company_id,journal_id,kind,amount,foreign_amount,request_id,created_by)
   SELECT d.id,d.company_id,jid,'recognition',pl.debit+pl.credit,pl.foreign_debit+pl.foreign_credit,jid,release_actor
   FROM tw_accounting_journal_lines pl WHERE pl.journal_id=d.journal_id AND pl.line_number=d.pnl_line_number;
  END LOOP;
  PERFORM tw_accounting_finish_receipt_journal(jid);
 END LOOP;
 RETURN NEW;
END $$;

ALTER TABLE tw_accounting_journals DROP CONSTRAINT tw_pending_source;
ALTER TABLE tw_accounting_journals ADD CONSTRAINT tw_pending_source CHECK(status<>'pending' OR source_invoice_id IS NOT NULL AND reversal_of IS NULL OR resume_status IS NOT NULL OR automatic_source IN('cost_invoice','cost_adjustment','media_client_credit_note','media_vendor_credit_note','media_client_debit_note','media_vendor_debit_note','campaign_deferral','campaign_deferral_release','campaign_deferral_adjustment','invoice_prebilling_correction'));

CREATE OR REPLACE FUNCTION public.tw_accounting_deferral_edit_journals(p_source uuid) RETURNS TABLE(id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH RECURSIVE journals(id) AS (
  SELECT x FROM tw_accounting_pending_deferral_edits e CROSS JOIN LATERAL (
   SELECT (e.snapshot->>'journal_id')::uuid x UNION SELECT (e.snapshot->>'release_journal_id')::uuid
   UNION SELECT m.journal_id FROM tw_accounting_deferral_movements m WHERE m.deferral_id=e.deferral_id
  ) seed WHERE e.source_journal_id=p_source AND x IS NOT NULL
  UNION
  SELECT CASE WHEN c.original_journal_id=j.id THEN c.correction_journal_id ELSE c.original_journal_id END
  FROM journals j JOIN tw_accounting_prebilling_corrections c ON j.id IN(c.original_journal_id,c.correction_journal_id)
 ) SELECT id FROM journals;
$$;

CREATE FUNCTION public.tw_accounting_sync_deferral_basis(p_id uuid,p_total numeric,p_native numeric) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t record;
BEGIN
 SELECT * INTO STRICT t FROM tw_accounting_deferral_totals(p_id);
 IF p_total IS NULL OR p_native IS NULL OR p_total<0 OR p_native<0 THEN RAISE EXCEPTION 'Invalid revised prebilling basis';END IF;
 IF p_total<>t.total OR p_native<>t.native THEN
  PERFORM tw_accounting_deferral_movement(p_id,'basis_adjustment',p_total-t.total,p_native-t.native,(now() AT TIME ZONE 'Africa/Cairo')::date,gen_random_uuid(),'Invoice correction / separate prebilling adjustment');
 END IF;
END $$;
REVOKE ALL ON FUNCTION tw_accounting_sync_deferral_basis(uuid,numeric,numeric) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.tw_accounting_post_new_achievement(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t record;local_target numeric;native_target numeric;
BEGIN
 IF EXISTS(SELECT 1 FROM tw_accounting_pending_deferral_edits WHERE deferral_id=p_id) THEN RETURN;END IF;
 IF NOT EXISTS(SELECT 1 FROM tw_accounting_live_deferrals d JOIN tw_accounting_journals j ON j.id=d.journal_id WHERE d.id=p_id AND j.status='posted') THEN RETURN;END IF;
 SELECT * INTO STRICT t FROM tw_accounting_deferral_totals(p_id);
 native_target:=round(t.native*t.achieved,2);local_target:=round(t.total*t.achieved,2);
 IF native_target<>t.recognized_native OR local_target<>t.recognized THEN
  PERFORM tw_accounting_deferral_movement(p_id,'recognition',local_target-t.recognized,native_target-t.recognized_native,(now() AT TIME ZONE 'Africa/Cairo')::date,gen_random_uuid(),'Repost / new achievement transfer / prebilling to revenue');
 END IF;
END $$;
REVOKE ALL ON FUNCTION tw_accounting_post_new_achievement(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Store recalculated source totals while journals are pending. Reactivate the
-- immutable entries first, then append adjustments and achievement transfers.
ALTER TABLE tw_accounting_pending_deferral_edits ADD COLUMN revised_total numeric,ADD COLUMN revised_native numeric;
DO $$ DECLARE b text;start_at integer;end_at integer;old text;BEGIN
 b:=pg_get_functiondef('tw_accounting_resume_deferrals(uuid)'::regprocedure);
 start_at:=strpos(b,'  UPDATE tw_accounting_journal_lines SET debit=CASE WHEN debit>0 THEN amount ELSE 0 END');
 end_at:=strpos(b,E' END LOOP;\n IF EXISTS(SELECT 1 FROM tw_accounting_journal_lines');
 IF start_at=0 OR end_at<start_at THEN RAISE EXCEPTION 'Recognition amount writer changed';END IF;
 b:=substr(b,1,start_at-1)||'  UPDATE tw_accounting_pending_deferral_edits SET revised_total=amount,revised_native=native WHERE source_journal_id=p_journal AND deferral_id=d.id;'||E'\n'||substr(b,end_at);
 -- Keep snapshots until every shared source is ready; a completed source marks
 -- its revision ready instead of deleting the dependency too early.
 b:=replace(b,'DELETE FROM tw_accounting_pending_deferral_edits WHERE source_journal_id=p_journal;', 'UPDATE tw_accounting_pending_deferral_edits SET snapshot=snapshot||''{"ready":true}''::jsonb WHERE source_journal_id=p_journal;');
 b:=replace(b,'WHERE remaining.id=j.id);','WHERE remaining.id=j.id AND coalesce(e.snapshot->>''ready'',''false'')<>''true'');');
 old:=$s$ PERFORM set_config('tw.deferral_correction','',true);$s$;
 b:=replace(b,old,$s$
 FOR e IN SELECT DISTINCT ON(x.deferral_id) x.* FROM tw_accounting_pending_deferral_edits x
  JOIN tw_accounting_live_deferrals d ON d.id=x.deferral_id JOIN tw_accounting_journals j ON j.id=d.journal_id
  WHERE j.id=ANY(jn) AND j.status='posted' AND x.snapshot->>'ready'='true' ORDER BY x.deferral_id,x.created_at DESC,x.source_journal_id
 LOOP
  -- The latest source rows are authoritative after all shared corrections.
  SELECT sum(l.debit+l.credit),sum(l.foreign_debit+l.foreign_credit) INTO amount,native
   FROM tw_accounting_live_deferrals d JOIN tw_accounting_journal_lines l ON l.journal_id::text||':'||l.line_number=ANY(d.source_line_ids) WHERE d.id=e.deferral_id;
  PERFORM tw_accounting_sync_deferral_basis(e.deferral_id,amount,native);
 END LOOP;
 DELETE FROM tw_accounting_pending_deferral_edits x USING tw_accounting_live_deferrals d,tw_accounting_journals j
  WHERE x.deferral_id=d.id AND j.id=d.journal_id AND j.id=ANY(jn) AND j.status='posted' AND x.snapshot->>'ready'='true';
 FOR d IN SELECT * FROM tw_accounting_live_deferrals WHERE journal_id=ANY(jn) LOOP PERFORM tw_accounting_post_new_achievement(d.id);END LOOP;
 PERFORM set_config('tw.deferral_correction','',true);$s$);
 EXECUTE b;
END $$;

DO $$ DECLARE b text;BEGIN
 b:=pg_get_functiondef('tw_accounting_pause_deferrals(uuid,text)'::regprocedure);
 b:=replace(b,'ON CONFLICT DO NOTHING;','ON CONFLICT(source_journal_id,deferral_id) DO UPDATE SET snapshot=EXCLUDED.snapshot,reason=EXCLUDED.reason,created_at=now(),revised_total=NULL,revised_native=NULL;');EXECUTE b;
END $$;

-- Movement journals cannot be independently unposted or edited around the
-- source workflow. The same authenticated, audited correction capability applies.
CREATE FUNCTION public.tw_accounting_deferral_movement_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status AND OLD.status='posted' AND EXISTS(SELECT 1 FROM tw_accounting_deferral_movements WHERE journal_id=OLD.id) THEN
  IF NEW.status<>'pending' OR NOT tw_accounting_can_manage() OR NOT EXISTS(SELECT 1 FROM tw_accounting_pending_deferral_edits e CROSS JOIN LATERAL tw_accounting_deferral_edit_journals(e.source_journal_id) j WHERE e.source_journal_id::text=current_setting('tw.deferral_correction',true) AND j.id=OLD.id) THEN
   RAISE EXCEPTION 'This achievement JV is linked to prebilling. Unpost its source invoice to correct the linked entries together.';
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION tw_accounting_deferral_movement_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER accounting_deferral_movement_guard BEFORE UPDATE OF status ON tw_accounting_journals FOR EACH ROW EXECUTE FUNCTION tw_accounting_deferral_movement_guard();
NOTIFY pgrst,'reload schema';
COMMIT;
