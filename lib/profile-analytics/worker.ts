import type { SupabaseClient } from "@supabase/supabase-js";
import { analyticsConfig, workPlatformId } from "./config";
import { normalizeAnalytics, username } from "./normalize";

export type ProfileAnalyticsJob = {
  provider_run_id?: string;
  id: string;
  account_id: string;
  identifier: string;
  platform: string;
  work_platform_id: string;
  free_until?: string | null;
};

async function fail(db: SupabaseClient, job: ProfileAnalyticsJob, state: string, reason: string) {
  const result = await db.rpc("fail_profile_analytics", { p_request: job.id, p_state: state, p_reason: reason });
  if (result.error) throw new Error("premium_failure_persistence_failed");
}

export async function publishSavedAnalytics(db: SupabaseClient, job: ProfileAnalyticsJob, raw: unknown) {
  let document;
  try {
    document = normalizeAnalytics(raw, job);
  } catch {
    await fail(db, job, "invalid", "invalid_or_incomplete_report");
    return;
  }
  const result = await db.rpc("publish_profile_analytics", { p_request: job.id, p_document: document });
  if (result.error?.message === "account_changed") {
    await fail(db, job, "invalid", "account_changed");
  } else if (result.error) {
    throw new Error("premium_publication_failed");
  }
}

export async function processProfileAnalytics(db: SupabaseClient, transport = fetch) {
  const config = analyticsConfig();
  const pending = await db.from("profile_analytics_requests")
    .select("id,identifier,work_platform_id,account_id,platform,snapshot:ipl_snapshots!profile_analytics_requests_snapshot_id_fkey(raw_snapshot)")
    .eq("state", "received").order("created_at").limit(1).maybeSingle();
  if (pending.error) throw new Error("premium_replay_lookup_failed");
  if (pending.data) {
    const raw = (pending.data.snapshot as unknown as { raw_snapshot: unknown } | null)?.raw_snapshot;
    await publishSavedAnalytics(db, pending.data, raw);
  }
  if (!config.enabled) return;

  const claim = await db.rpc("claim_profile_analytics", { p_environment: config.environment });
  if (claim.error) throw new Error("premium_claim_failed");
  const job = (claim.data as ProfileAnalyticsJob[] | null)?.[0];
  if (!job) return;
  await dispatchClaimedProfileAnalytics(db, job, config, transport);
}

export async function dispatchClaimedProfileAnalytics(
  db: SupabaseClient, job: ProfileAnalyticsJob, config: ReturnType<typeof analyticsConfig>, transport = fetch,
) {
  if (workPlatformId(job.platform) !== job.work_platform_id) {
    await fail(db, job, "cancelled", "platform_configuration_changed");
    return;
  }

  const account = await db.from("influencer_platform_accounts")
    .select("normalized_username,handle,platform,influencer_id").eq("id", job.account_id).maybeSingle();
  const run = await db.from("ipl_provider_runs").select("influencer_id").eq("id", job.provider_run_id).maybeSingle();
  if (account.error || run.error || !account.data || !run.data || account.data.influencer_id !== run.data.influencer_id || account.data.platform !== job.platform
    || username(account.data.normalized_username || account.data.handle || "") !== job.identifier) {
    await fail(db, job, "cancelled", "account_not_verified_before_dispatch");
    return;
  }
  if (job.free_until && Date.parse(job.free_until) <= Date.now() + 90_000) {
    await fail(db, job, "cancelled", "free_refresh_window_expired");
    return;
  }

  let response: Response;
  try {
    response = await transport(config.baseUrl + "/v1/social/creators/profiles/analytics", {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(90_000),
      headers: {
        Authorization: "Basic " + Buffer.from(config.clientId + ":" + config.secret).toString("base64"),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ identifier: job.identifier, work_platform_id: job.work_platform_id }),
    });
  } catch {
    await fail(db, job, "uncertain", "provider_outcome_unknown");
    return;
  }
  if (!response.ok) {
    await fail(db, job, "failed", "provider_http_" + response.status);
    return;
  }
  if (response.status === 204) {
    await fail(db, job, "failed", "provider_profile_not_found");
    return;
  }
  let raw: unknown;
  try {
    const body = await response.text();
    raw = body.trim() ? JSON.parse(body) : null;
  } catch {
    await fail(db, job, "uncertain", "provider_response_unreadable");
    return;
  }
  if (raw === null || (typeof raw === "object" && Object.keys(raw).length === 0)) {
    await fail(db, job, "failed", "provider_profile_not_found");
    return;
  }
  const saved = await db.rpc("save_profile_analytics_response", { p_request: job.id, p_raw: raw });
  if (saved.error) {
    await fail(db, job, "uncertain", "raw_response_persistence_failed");
    return;
  }
  await publishSavedAnalytics(db, job, raw);
}
