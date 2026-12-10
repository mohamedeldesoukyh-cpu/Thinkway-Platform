-- Development only. All fixtures and period changes roll back.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL statement_timeout='30s';
SET LOCAL lock_timeout='5s';
CREATE TEMP TABLE campaign_lines (LIKE public.campaign_lines INCLUDING DEFAULTS);
GRANT SELECT,UPDATE ON pg_temp.campaign_lines TO authenticated;
CREATE TRIGGER a_calculate BEFORE UPDATE ON pg_temp.campaign_lines
 FOR EACH ROW EXECUTE FUNCTION public.compute_campaign_line_financials();
CREATE TRIGGER b_billing BEFORE UPDATE ON pg_temp.campaign_lines
 FOR EACH ROW EXECUTE FUNCTION public.enforce_campaign_line_billing_lock();
CREATE TRIGGER c_period BEFORE UPDATE ON pg_temp.campaign_lines
 FOR EACH ROW EXECUTE FUNCTION public.enforce_financial_period_lock();
CREATE TRIGGER d_posted BEFORE UPDATE ON pg_temp.campaign_lines
 FOR EACH ROW EXECUTE FUNCTION public.guard_posted_campaign_edit();
DO $$
DECLARE actor uuid; assignment uuid; line uuid; company uuid; invoice uuid:=gen_random_uuid(); blocked boolean;
BEGIN
 IF has_function_privilege('anon','public.tw_accounting_cost_sync_allowed(text,jsonb,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous access enabled'; END IF;
 IF NOT has_function_privilege('authenticated','public.tw_accounting_cost_sync_allowed(text,jsonb,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.tw_accounting_cost_sync_allowed(text,jsonb,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Trigger caller lacks execute'; END IF;
 SELECT p.id INTO STRICT actor FROM public.profiles p JOIN public.roles r ON r.id=p.role_id WHERE r.slug='super_admin' AND p.is_active LIMIT 1;
 SELECT a.id,a.campaign_line_id INTO STRICT assignment,line FROM public.campaign_influencers a WHERE a.campaign_line_id IS NOT NULL LIMIT 1;
 SELECT id INTO STRICT company FROM public.tw_accounting_companies LIMIT 1;
 INSERT INTO pg_temp.campaign_lines(id,campaign_header_id,name,document_number,revenue,revenue_before_vat,cost,cost_before_vat,revenue_vat_percent,revenue_vat_exempt,cost_vat_percent,cost_vat_exempt,fx_rate,metadata,billing_invoiced_at)
 SELECT gen_random_uuid(),campaign_header_id,'QA predicate lock','QA-PREDICATE-LOCK',30000,30000,10000,10000,14,false,0,true,1,'{}','2090-01-15' FROM public.campaign_lines WHERE id=line;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2')::text,true);
 SET LOCAL ROLE authenticated;
 IF public.tw_accounting_cost_sync_allowed('campaign_lines','{}','{}') THEN RAISE EXCEPTION 'Unscoped call allowed'; END IF;
 UPDATE pg_temp.campaign_lines SET revenue_before_vat=30434.7826;
 IF (SELECT revenue FROM pg_temp.campaign_lines)<>30434.78 THEN RAISE EXCEPTION 'Authenticated price calculation failed'; END IF;
 UPDATE pg_temp.campaign_lines SET revenue_locked=true,vat_locked=true;
 blocked:=false;
 BEGIN UPDATE pg_temp.campaign_lines SET revenue_before_vat=40000;
 EXCEPTION WHEN check_violation THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Invoice revenue lock bypassed'; END IF;
 blocked:=false;
 BEGIN UPDATE pg_temp.campaign_lines SET revenue_vat_percent=0;
 EXCEPTION WHEN check_violation THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Invoice VAT lock bypassed'; END IF;
 UPDATE pg_temp.campaign_lines SET revenue_locked=false,vat_locked=false;
 RESET ROLE;
 INSERT INTO public.financial_periods(year,month,status) VALUES(2090,1,'fully_locked') ON CONFLICT(year,month) DO UPDATE SET status='fully_locked';
 SET LOCAL ROLE authenticated;
 blocked:=false;
 BEGIN UPDATE pg_temp.campaign_lines SET revenue_before_vat=40000;
 EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE '%Financial period is fully locked%' THEN RAISE; END IF; blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Financial period lock bypassed'; END IF;
 RESET ROLE;
 UPDATE public.financial_periods SET status='open' WHERE year=2090 AND month=1;
 INSERT INTO public.creator_supplier_invoices(id,request_id,assignment_id,status,country_code,currency,supplier_name,recorded_by)
 VALUES(invoice,gen_random_uuid(),assignment,'not_received','EG','EGP','QA predicate lock',actor);
 UPDATE pg_temp.campaign_lines SET id=line;
 INSERT INTO public.tw_accounting_media_postings(source_type,source_id,company_id,status,created_by)
 VALUES('supplier_invoice',invoice,company,'posted',actor);
 SET LOCAL ROLE authenticated;
 blocked:=false;
 BEGIN UPDATE pg_temp.campaign_lines SET revenue_before_vat=40000;
 EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE '%locked by a posted Accounting document%' THEN RAISE; END IF; blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Posted Accounting lock bypassed'; END IF;
 PERFORM set_config('tw.accounting_cost_sync',gen_random_uuid()::text,true);
 blocked:=false;
 BEGIN UPDATE pg_temp.campaign_lines SET revenue_before_vat=40000;
 EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE '%locked by a posted Accounting document%' THEN RAISE; END IF; blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Forged sync context bypassed Accounting lock'; END IF;
 RESET ROLE;
 RAISE NOTICE 'PASS authenticated price update; invoice revenue/VAT, closed period, posted Accounting and forged-context locks; anon denied';
END $$;
ROLLBACK;
