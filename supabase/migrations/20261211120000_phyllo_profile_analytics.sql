-- Premium dispatch and accounting share one durable record per confirmed analysis.
CREATE TABLE public.profile_analytics_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  environment text NOT NULL CHECK (environment IN ('staging', 'production')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  allocation integer NOT NULL CHECK (allocation BETWEEN 1 AND 500),
  external_consumed integer NOT NULL DEFAULT 0 CHECK (external_consumed >= 0),
  accepting_requests boolean NOT NULL DEFAULT false,
  EXCLUDE USING gist (tstzrange(starts_at, ends_at, '[)') WITH &&)
    WHERE (environment = 'production'),
  EXCLUDE USING gist (tstzrange(starts_at, ends_at, '[)') WITH &&)
    WHERE (environment = 'staging')
);

CREATE TABLE public.profile_analytics_requests (
  id uuid PRIMARY KEY,
  period_id uuid NOT NULL REFERENCES public.profile_analytics_periods(id),
  provider_run_id uuid NOT NULL UNIQUE REFERENCES public.ipl_provider_runs(id),
  account_id uuid REFERENCES public.influencer_platform_accounts(id) ON DELETE SET NULL,
  actor_id uuid NOT NULL,
  identifier text NOT NULL,
  platform text NOT NULL,
  work_platform_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('reserved','dispatching','uncertain','failed','received','published','invalid','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  dispatched_at timestamptz,
  snapshot_id uuid UNIQUE REFERENCES public.ipl_snapshots(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX profile_analytics_one_pending ON public.profile_analytics_requests(account_id)
  WHERE state IN ('reserved','dispatching','uncertain','received');
CREATE INDEX profile_analytics_period_usage ON public.profile_analytics_requests(period_id, state);
CREATE INDEX profile_analytics_pending ON public.profile_analytics_requests(state, created_at)
  WHERE state IN ('reserved','dispatching','received');

CREATE TABLE public.creator_dna_accounts (
  platform_account_id uuid PRIMARY KEY REFERENCES public.influencer_platform_accounts(id) ON DELETE RESTRICT,
  active_snapshot_id uuid NOT NULL UNIQUE REFERENCES public.ipl_snapshots(id) ON DELETE RESTRICT,
  document jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profile_analytics_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_analytics_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_dna_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_analytics_periods, public.profile_analytics_requests, public.creator_dna_accounts FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profile_analytics_periods, public.profile_analytics_requests, public.creator_dna_accounts TO service_role;

-- IPL has existing read policies for standard snapshots. Premium raw data and
-- provider metadata may only be accessed through authorized server readers.
CREATE POLICY ipl_snapshots_premium_private ON public.ipl_snapshots AS RESTRICTIVE
  FOR SELECT TO authenticated USING (provider <> 'phyllo');
CREATE POLICY ipl_runs_premium_private ON public.ipl_provider_runs AS RESTRICTIVE
  FOR SELECT TO authenticated USING (provider <> 'phyllo');

INSERT INTO public.permissions(slug, resource, action, description) VALUES
 ('profile_analytics.read', 'profile_analytics', 'read', 'View saved creator analytics'),
 ('profile_analytics.generate', 'profile_analytics', 'generate', 'Generate a paid creator analytics report'),
 ('profile_analytics.admin', 'profile_analytics', 'admin', 'Manage creator analytics usage and reprocessing')
ON CONFLICT (slug) DO NOTHING;

-- Retain the upper bound when an analysis crosses Phyllo's reset boundary.
CREATE FUNCTION public.profile_analytics_used_units(p_period uuid)
RETURNS integer LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT count(r.id) FILTER (WHERE r.state <> 'cancelled' AND request_period.environment = b.environment AND (
    r.period_id = b.id OR (request_period.starts_at < b.starts_at AND (
      r.state IN ('dispatching','uncertain') OR run.completed_at >= b.starts_at OR
      (r.state = 'received' AND r.dispatched_at >= b.starts_at - interval '5 minutes')
    ))
  ))::integer + b.external_consumed
  FROM public.profile_analytics_periods b
  LEFT JOIN public.profile_analytics_periods request_period ON request_period.environment = b.environment
    AND request_period.starts_at <= b.starts_at
  LEFT JOIN public.profile_analytics_requests r ON r.period_id = request_period.id
  LEFT JOIN public.ipl_provider_runs run ON run.id = r.provider_run_id
  WHERE b.id = p_period
  GROUP BY b.external_consumed;
$$;

CREATE FUNCTION public.reserve_profile_analytics(
  p_id uuid, p_actor uuid, p_account uuid, p_environment text, p_work_platform uuid, p_identifier text, p_period uuid, p_base_snapshot uuid
) RETURNS uuid LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  billing public.profile_analytics_periods%ROWTYPE;
  account public.influencer_platform_accounts%ROWTYPE;
  previous public.profile_analytics_requests%ROWTYPE;
  used integer;
  run_id uuid;
BEGIN
  SELECT * INTO billing FROM public.profile_analytics_periods
    WHERE environment = p_environment AND now() >= starts_at AND now() < ends_at FOR UPDATE;
  IF NOT FOUND OR NOT billing.accepting_requests OR billing.id <> p_period THEN RAISE EXCEPTION 'subscription_unavailable'; END IF;

  SELECT * INTO account FROM public.influencer_platform_accounts WHERE id = p_account FOR UPDATE;
  IF NOT FOUND OR lower(trim(leading '@' FROM coalesce(nullif(account.normalized_username,''), account.handle))) IS DISTINCT FROM lower(p_identifier)
    THEN RAISE EXCEPTION 'account_changed'; END IF;

  SELECT * INTO previous FROM public.profile_analytics_requests WHERE id = p_id;
  IF FOUND THEN
    IF previous.actor_id <> p_actor OR previous.account_id IS DISTINCT FROM p_account THEN RAISE EXCEPTION 'invalid_confirmation'; END IF;
    RETURN previous.id;
  END IF;
  SELECT * INTO previous FROM public.profile_analytics_requests
    WHERE account_id = p_account AND state IN ('reserved','dispatching','uncertain','received');
  IF FOUND THEN RETURN previous.id; END IF;

  IF (SELECT active_snapshot_id FROM public.creator_dna_accounts WHERE platform_account_id = account.id)
      IS DISTINCT FROM p_base_snapshot THEN RAISE EXCEPTION 'report_changed'; END IF;

  used := public.profile_analytics_used_units(billing.id);
  IF used IS NULL OR used >= billing.allocation THEN RAISE EXCEPTION 'allocation_exhausted'; END IF;

  INSERT INTO public.ipl_provider_runs(provider, influencer_id, platform_account_id, platform, metadata)
    VALUES ('phyllo', account.influencer_id, account.id, account.platform, jsonb_build_object('environment', p_environment))
    RETURNING id INTO run_id;
  INSERT INTO public.profile_analytics_requests(id, period_id, provider_run_id, account_id, actor_id, identifier, platform, work_platform_id, state)
    VALUES (p_id, billing.id, run_id, account.id, p_actor, p_identifier, account.platform, p_work_platform, 'reserved');
  RETURN p_id;
END $$;

CREATE FUNCTION public.claim_profile_analytics(p_environment text)
RETURNS SETOF public.profile_analytics_requests LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  queued public.profile_analytics_requests%ROWTYPE;
BEGIN
  -- An abandoned dispatch may already have reached the provider. Never reclaim it.
  UPDATE public.profile_analytics_requests r SET state = 'uncertain'
    FROM public.profile_analytics_periods b WHERE r.period_id = b.id
    AND b.environment = p_environment AND r.state = 'dispatching'
    AND r.dispatched_at < now() - interval '5 minutes';

  UPDATE public.profile_analytics_requests r SET state = 'cancelled'
    FROM public.profile_analytics_periods b WHERE r.period_id = b.id
    AND b.environment = p_environment AND r.state = 'reserved'
    AND (now() >= b.ends_at OR r.account_id IS NULL);

  SELECT r.* INTO queued FROM public.profile_analytics_requests r
    JOIN public.profile_analytics_periods b ON b.id = r.period_id
    WHERE b.environment = p_environment AND b.accepting_requests AND now() < b.ends_at
      AND r.state = 'reserved'
    ORDER BY r.created_at LIMIT 1 FOR UPDATE OF r SKIP LOCKED;
  IF NOT FOUND THEN RETURN; END IF;

  UPDATE public.ipl_provider_runs SET status = 'running', started_at = now() WHERE id = queued.provider_run_id;
  RETURN QUERY UPDATE public.profile_analytics_requests SET state = 'dispatching', dispatched_at = now()
    WHERE id = queued.id RETURNING *;
END $$;

REVOKE ALL ON FUNCTION public.reserve_profile_analytics(uuid,uuid,uuid,text,uuid,text,uuid,uuid), public.claim_profile_analytics(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.profile_analytics_used_units(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_profile_analytics(uuid,uuid,uuid,text,uuid,text,uuid,uuid), public.claim_profile_analytics(text) TO service_role;


GRANT EXECUTE ON FUNCTION public.profile_analytics_used_units(uuid) TO service_role;
