BEGIN;
CREATE FUNCTION tw_accounting_assignment_description(p_description text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce((SELECT concat_ws(' / ',a.document_number,
 regexp_replace(a.name,'[[:space:]]*[·•][[:space:]]*Option[[:space:]]+[0-9]+','','gi'),
 (SELECT string_agg(code,', ' ORDER BY code) FROM (SELECT DISTINCT CASE lower(d.platform)
 WHEN 'instagram' THEN 'IG' WHEN 'ig' THEN 'IG' WHEN 'tiktok' THEN 'TT' WHEN 'tt' THEN 'TT'
 WHEN 'facebook' THEN 'FB' WHEN 'fb' THEN 'FB' WHEN 'youtube' THEN 'YT' WHEN 'yt' THEN 'YT' ELSE upper(d.platform) END code
 FROM assignment_deliverables d WHERE d.campaign_line_id=a.id) platforms))
 FROM campaign_lines a WHERE coalesce((tw_module_access()->>'accounting')::boolean,false) AND a.document_number=substring(p_description from 'TW-[0-9]{4}-[0-9]+-[A-Z]+')),p_description);
$$;
REVOKE ALL ON FUNCTION tw_accounting_assignment_description(text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION tw_accounting_assignment_description(text) TO authenticated;
DO $$ DECLARE b text;needle text;BEGIN
 b:=pg_get_functiondef('tw_accounting_statement_filtered(uuid,date,date,text,text,uuid,text,integer,uuid,jsonb)'::regprocedure);
 needle:=' rows AS(SELECT journal_id id';
 IF strpos(b,needle)=0 THEN RAISE EXCEPTION 'Statement row projection changed';END IF;
 b:=replace(b,needle,' detail_rows AS(SELECT journal_id id');
 needle:='LIMIT 100 OFFSET p_offset)';
 IF strpos(b,needle)=0 THEN RAISE EXCEPTION 'Statement pagination changed';END IF;
 b:=replace(b,needle,$s$),
 grouped_details AS(
  SELECT (jsonb_agg(to_jsonb(r) ORDER BY line)->0) payload,min(line) first_line,
   sum(debit::numeric) debit,sum(credit::numeric) credit,sum(foreign_debit::numeric) foreign_debit,sum(foreign_credit::numeric) foreign_credit,
   sum(trx_debit::numeric) trx_debit,sum(trx_credit::numeric) trx_credit,count(*) grouped_count
  FROM detail_rows r GROUP BY id,account,currency,report_currency,subaccount_id,party,
   CASE WHEN debit::numeric>0 THEN 'D' ELSE 'C' END,
   CASE WHEN transaction_type IN('invoice','cost','receipt','payment') THEN coalesce(substring(description from 'TW-[0-9]{4}-[0-9]+-[A-Z]+'),line::text) ELSE line::text END
 ),
 display_balances AS(
  SELECT g.*,t.opening::numeric+sum(g.debit-g.credit) OVER(PARTITION BY payload->>'account',payload->>'report_currency' ORDER BY payload->>'date',payload->>'number',payload->>'id',first_line ROWS UNBOUNDED PRECEDING) revised_balance
  FROM grouped_details g JOIN totals t ON t.account=payload->>'account' AND t.currency=payload->>'report_currency'
 ),
 rows AS(SELECT payload||jsonb_build_object('line',first_line,'debit',debit::text,'credit',credit::text,'foreign_debit',foreign_debit::text,'foreign_credit',foreign_credit::text,'trx_debit',trx_debit::text,'trx_credit',trx_credit::text,'balance',revised_balance::text)
  ||CASE WHEN grouped_count>1 THEN jsonb_build_object('description',tw_accounting_assignment_description(payload->>'description'),'entered_description',tw_accounting_assignment_description(payload->>'description')) ELSE '{}'::jsonb END value
  FROM display_balances ORDER BY payload->>'report_currency',payload->>'account',payload->>'date',payload->>'number',payload->>'id',first_line LIMIT 100 OFFSET p_offset)$s$);
 b:=replace(b,'jsonb_agg(r) FROM rows r','jsonb_agg(r.value) FROM rows r');
 b:=replace(b,'coalesce((SELECT sum(count) FROM totals),0)','(SELECT count(*) FROM grouped_details)');
 EXECUTE b;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
