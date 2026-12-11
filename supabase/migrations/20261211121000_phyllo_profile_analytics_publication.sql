CREATE FUNCTION public.save_profile_analytics_response(p_request uuid, p_raw jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  job public.profile_analytics_requests%ROWTYPE;
  run public.ipl_provider_runs%ROWTYPE;
  report uuid;
BEGIN
  SELECT * INTO job FROM public.profile_analytics_requests WHERE id = p_request FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_missing'; END IF;
  IF job.snapshot_id IS NOT NULL THEN RETURN job.snapshot_id; END IF;
  IF job.state NOT IN ('dispatching', 'uncertain') THEN RAISE EXCEPTION 'invalid_request_state'; END IF;
  PERFORM 1 FROM public.influencer_platform_accounts WHERE id = job.account_id FOR UPDATE;
  SELECT * INTO STRICT run FROM public.ipl_provider_runs WHERE id = job.provider_run_id;
  INSERT INTO public.ipl_snapshots(provider_run_id, influencer_id, platform_account_id, provider, platform,
    raw_snapshot, normalized_snapshot, snapshot_type, is_latest, audit_metadata)
  VALUES (run.id, run.influencer_id, job.account_id, 'phyllo', job.platform, p_raw, '{}'::jsonb,
    'profile_analytics', false, jsonb_build_object('request_id', job.id, 'requested_by', job.actor_id))
  RETURNING id INTO report;
  UPDATE public.profile_analytics_requests SET snapshot_id = report, state = 'received' WHERE id = job.id;
  RETURN report;
END $$;

CREATE FUNCTION public.publish_profile_analytics(p_request uuid, p_document jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  job public.profile_analytics_requests%ROWTYPE;
  account public.influencer_platform_accounts%ROWTYPE;
  snapshot public.ipl_snapshots%ROWTYPE;
  current_doc jsonb;
  old_snapshot uuid;
  identity_key text;
BEGIN
  SELECT * INTO STRICT job FROM public.profile_analytics_requests WHERE id = p_request FOR UPDATE;
  IF job.state NOT IN ('received', 'published') THEN RAISE EXCEPTION 'invalid_request_state'; END IF;
  SELECT * INTO account FROM public.influencer_platform_accounts WHERE id = job.account_id FOR UPDATE;
  IF NOT FOUND OR account.platform IS DISTINCT FROM job.platform
    OR lower(trim(leading '@' FROM coalesce(nullif(account.normalized_username,''), account.handle))) IS DISTINCT FROM lower(job.identifier)
    THEN RAISE EXCEPTION 'account_changed'; END IF;
  SELECT * INTO STRICT snapshot FROM public.ipl_snapshots WHERE id = job.snapshot_id;
  IF snapshot.platform_account_id IS DISTINCT FROM account.id OR snapshot.influencer_id IS DISTINCT FROM account.influencer_id
    THEN RAISE EXCEPTION 'account_changed'; END IF;

  SELECT document, active_snapshot_id INTO current_doc, old_snapshot
    FROM public.creator_dna_accounts WHERE platform_account_id = account.id;
  IF job.state = 'published' AND old_snapshot IS DISTINCT FROM snapshot.id THEN RETURN snapshot.id; END IF;

  -- Canonical values are field envelopes. Missing values never delete existing
  -- observations. The immutable report is read from its own normalized snapshot.
  identity_key := lower(job.platform || ':' || job.identifier);
  IF current_doc->>'identityKey' IS DISTINCT FROM identity_key THEN current_doc := '{}'::jsonb; END IF;
  IF current_doc->'fields'->'identity'->>'external_id' IS NOT NULL
    AND p_document->'fields'->'identity'->>'external_id' IS NOT NULL
    AND current_doc->'fields'->'identity'->>'external_id' <> p_document->'fields'->'identity'->>'external_id'
    THEN RAISE EXCEPTION 'account_changed'; END IF;
  p_document := jsonb_set(p_document, '{identityKey}', to_jsonb(identity_key));

  INSERT INTO public.creator_dna_accounts(platform_account_id, active_snapshot_id, document)
    VALUES (account.id, snapshot.id, jsonb_set(p_document, '{canonical}',
      coalesce(current_doc->'canonical', '{}'::jsonb) || (p_document->'canonical')))
    ON CONFLICT (platform_account_id) DO UPDATE SET
      active_snapshot_id = excluded.active_snapshot_id, document = excluded.document, updated_at = now();
  IF job.state = 'received' THEN
    UPDATE public.ipl_snapshots SET is_latest = false
      WHERE platform_account_id = account.id AND provider = 'phyllo' AND is_latest;
    UPDATE public.ipl_snapshots SET normalized_snapshot = p_document, is_latest = true WHERE id = snapshot.id;
    UPDATE public.profile_analytics_requests SET state = 'published' WHERE id = job.id;
    UPDATE public.ipl_provider_runs SET external_run_id = p_document->'metadata'->>'reportId',
      status = 'completed', completed_at = now() WHERE id = job.provider_run_id;
  ELSE
    -- Rebuild the active report from its saved response after mapping changes.
    UPDATE public.ipl_snapshots SET normalized_snapshot = p_document WHERE id = snapshot.id;
  END IF;
  RETURN snapshot.id;
END $$;

CREATE FUNCTION public.fail_profile_analytics(p_request uuid, p_state text, p_reason text)
RETURNS void LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  run_id uuid;
BEGIN
  UPDATE public.profile_analytics_requests SET state = p_state
    WHERE id = p_request AND (
      (state = 'dispatching' AND p_state IN ('uncertain','failed','cancelled'))
      OR (state = 'received' AND p_state = 'invalid')
    ) RETURNING provider_run_id INTO run_id;
  IF FOUND THEN
    UPDATE public.ipl_provider_runs SET status = 'failed', error_message = left(p_reason, 120),
      completed_at = now() WHERE id = run_id;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.save_profile_analytics_response(uuid,jsonb), public.publish_profile_analytics(uuid,jsonb), public.fail_profile_analytics(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_profile_analytics_response(uuid,jsonb), public.publish_profile_analytics(uuid,jsonb), public.fail_profile_analytics(uuid,text,text) TO service_role;
