-- Record whether a reservation was quoted within Phyllo's existing paid window.
ALTER TABLE public.profile_analytics_requests ADD COLUMN free_until timestamptz;
CREATE INDEX profile_analytics_paid_window
  ON public.profile_analytics_requests(account_id, work_platform_id, identifier, dispatched_at DESC)
  WHERE state = 'published' AND free_until IS NULL;

CREATE FUNCTION public.profile_analytics_refresh_deadline(p_environment text, p_account uuid, p_work_platform uuid, p_identifier text)
RETURNS timestamptz LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT max(r.dispatched_at) + interval '720 hours'
  FROM public.profile_analytics_requests r
  JOIN public.profile_analytics_periods p ON p.id = r.period_id
  WHERE p.environment = p_environment AND r.account_id = p_account AND r.work_platform_id = p_work_platform
    -- The dispatch timestamp is a conservative start for the provider's 30-day window.
    AND r.identifier = p_identifier AND r.state = 'published' AND r.free_until IS NULL;
$$;

CREATE FUNCTION public.profile_analytics_credit_totals(p_period uuid)
RETURNS TABLE(used integer, held integer) LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT count(r.id)::integer + b.external_consumed,
    count(r.id) FILTER (WHERE r.state IN ('reserved', 'dispatching', 'received', 'uncertain'))::integer
  FROM public.profile_analytics_periods b
  LEFT JOIN public.profile_analytics_periods request_period ON request_period.environment = b.environment
    AND request_period.starts_at <= b.starts_at
  LEFT JOIN (public.profile_analytics_requests r JOIN public.ipl_provider_runs run ON run.id = r.provider_run_id)
    ON r.period_id = request_period.id
    AND r.free_until IS NULL AND r.state NOT IN ('failed', 'cancelled')
    AND (r.period_id = b.id OR (
      r.state IN ('dispatching','uncertain') OR run.completed_at >= b.starts_at OR
      (r.state = 'received' AND r.dispatched_at >= b.starts_at - interval '5 minutes')
    ))
  WHERE b.id = p_period
  GROUP BY b.external_consumed;
$$;

CREATE OR REPLACE FUNCTION public.profile_analytics_used_units(p_period uuid)
RETURNS integer LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT used FROM public.profile_analytics_credit_totals(p_period);
$$;

CREATE FUNCTION public.reserve_profile_analytics_quoted(
  p_id uuid, p_actor uuid, p_account uuid, p_environment text, p_work_platform uuid,
  p_identifier text, p_period uuid, p_base_snapshot uuid, p_max_units integer
) RETURNS uuid LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  billing public.profile_analytics_periods%ROWTYPE;
  account public.influencer_platform_accounts%ROWTYPE;
  previous public.profile_analytics_requests%ROWTYPE;
  free_deadline timestamptz;
  used integer;
  run_id uuid;
BEGIN
  IF coalesce(p_max_units, -1) NOT IN (0, 1) THEN RAISE EXCEPTION 'invalid_confirmation'; END IF;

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

  free_deadline := public.profile_analytics_refresh_deadline(p_environment, p_account, p_work_platform, p_identifier);
  IF free_deadline <= now() + interval '2 minutes' THEN free_deadline := NULL; END IF;
  IF free_deadline IS NULL THEN
    IF p_max_units = 0 THEN RAISE EXCEPTION 'credit_quote_changed'; END IF;
    used := public.profile_analytics_used_units(billing.id);
    IF used IS NULL OR used >= billing.allocation THEN RAISE EXCEPTION 'allocation_exhausted'; END IF;
  END IF;

  INSERT INTO public.ipl_provider_runs(provider, influencer_id, platform_account_id, platform, metadata)
    VALUES ('phyllo', account.influencer_id, account.id, account.platform, jsonb_build_object('environment', p_environment))
    RETURNING id INTO run_id;
  INSERT INTO public.profile_analytics_requests(id, period_id, provider_run_id, account_id, actor_id,
    identifier, platform, work_platform_id, state, free_until)
    VALUES (p_id, billing.id, run_id, account.id, p_actor, p_identifier, account.platform, p_work_platform, 'reserved', free_deadline);
  RETURN p_id;
END $$;

CREATE OR REPLACE FUNCTION public.reserve_profile_analytics(
  p_id uuid, p_actor uuid, p_account uuid, p_environment text, p_work_platform uuid, p_identifier text, p_period uuid, p_base_snapshot uuid
) RETURNS uuid LANGUAGE sql SET search_path = public, pg_temp AS $$
  SELECT public.reserve_profile_analytics_quoted(p_id, p_actor, p_account, p_environment, p_work_platform,
    p_identifier, p_period, p_base_snapshot, 1);
$$;

CREATE OR REPLACE FUNCTION public.claim_profile_analytics(p_environment text)
RETURNS SETOF public.profile_analytics_requests LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  queued public.profile_analytics_requests%ROWTYPE;
BEGIN
  UPDATE public.profile_analytics_requests r SET state = 'uncertain'
    FROM public.profile_analytics_periods b WHERE r.period_id = b.id
    AND b.environment = p_environment AND r.state = 'dispatching'
    AND r.dispatched_at < now() - interval '5 minutes';

  UPDATE public.profile_analytics_requests r SET state = 'cancelled'
    FROM public.profile_analytics_periods b WHERE r.period_id = b.id
    AND b.environment = p_environment AND r.state = 'reserved'
    AND (now() >= b.ends_at OR r.account_id IS NULL OR r.free_until <= now() + interval '2 minutes');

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

REVOKE ALL ON FUNCTION public.profile_analytics_refresh_deadline(text,uuid,uuid,text), public.profile_analytics_credit_totals(uuid),
  public.reserve_profile_analytics_quoted(uuid,uuid,uuid,text,uuid,text,uuid,uuid,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.profile_analytics_refresh_deadline(text,uuid,uuid,text), public.profile_analytics_credit_totals(uuid),
  public.reserve_profile_analytics_quoted(uuid,uuid,uuid,text,uuid,text,uuid,uuid,integer) TO service_role;

