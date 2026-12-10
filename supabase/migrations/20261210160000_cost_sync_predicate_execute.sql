BEGIN;
-- Invoker-security financial triggers also call this read-only predicate.
-- EXECUTE does not authorize a write: the predicate still requires the scoped
-- Accounting sync transaction, management access/MFA, matching assignment and
-- an allowlisted cost-only change. Keep all guard bodies and RLS unchanged.
GRANT EXECUTE ON FUNCTION public.tw_accounting_cost_sync_allowed(text,jsonb,jsonb)
  TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.tw_accounting_cost_sync_allowed(text,jsonb,jsonb)
  FROM PUBLIC, anon;
INSERT INTO supabase_migrations.schema_migrations(version,name,statements)
VALUES('20261210160000','cost_sync_predicate_execute','{}')
ON CONFLICT(version) DO NOTHING;
COMMIT;
