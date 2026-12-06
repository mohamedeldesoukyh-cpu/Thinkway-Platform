BEGIN;
-- Keep reporting's base-currency cost/profit in step with corrected net costs.
DO $$ DECLARE b text;BEGIN
 b:=pg_get_functiondef('tw_accounting_cost_sync_allowed(text,jsonb,jsonb)'::regprocedure);
 b:=replace(b,'''profit'',''profit_margin'',''markup_margin''','''profit'',''profit_margin'',''markup_margin'',''cost_base'',''profit_base''');EXECUTE b;
 b:=pg_get_functiondef('tw_accounting_sync_supplier_cost(uuid)'::regprocedure);
 b:=replace(b,'profit=round(coalesce(revenue,0)-net,2),',
 'cost_base=round(net/CASE WHEN l.fx_rate>0 THEN l.fx_rate ELSE 1 END,2),profit_base=round(coalesce(l.revenue_base,0)-round(net/CASE WHEN l.fx_rate>0 THEN l.fx_rate ELSE 1 END,2),2),profit=round(coalesce(revenue,0)-net,2),');EXECUTE b;
END $$;
INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES('20261206063000','supplier_correction_base_totals','{}') ON CONFLICT(version) DO NOTHING;
COMMIT;
