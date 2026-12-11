import { NextResponse } from "next/server";
import { analyticsAccess, analyticsReportLink } from "@/lib/profile-analytics/access";
import { apifyRefreshProjection, isProtectedAnalyticsField, newerApifyRefresh, numberFromProvider, type ApifyRefresh } from "@/lib/profile-analytics/apify-refresh";
import { analyticsConfig, isUuid, workPlatformId } from "@/lib/profile-analytics/config";
import { signConfirmation, verifyConfirmation } from "@/lib/profile-analytics/confirmation";
import { object, username } from "@/lib/profile-analytics/normalize";
import { dispatchClaimedProfileAnalytics, publishSavedAnalytics } from "@/lib/profile-analytics/worker";

export const maxDuration = 120;

type Context = { params: Promise<{ accountId: string }> };
function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function hasApprovedPilot(job: { actor_id: string; state: string; run: unknown; period: unknown }, actor: string) {
  const { analyticsPilotExpiresAt } = object(object(job.run).metadata);
  return job.actor_id === actor && job.state === "reserved" && object(job.period).environment === "production"
    && object(job.period).accepting_requests === false && typeof analyticsPilotExpiresAt === "string"
    && Date.parse(analyticsPilotExpiresAt) > Date.now();
}

export async function GET(request: Request, { params }: Context) {
  const { accountId } = await params;
  const access = await analyticsAccess(accountId, "read");
  if (!access) return reply({ error: "Analytics unavailable." }, 404);
  const { db, account } = access;
  const requestId = new URL(request.url).searchParams.get("request");
  if (requestId && !isUuid(requestId)) return reply({ error: "Invalid request." }, 400);
  const result = await db.from("creator_dna_accounts")
    .select("active_snapshot_id,document,updated_at").eq("platform_account_id", accountId).maybeSingle();
  if (result.error) return reply({ error: "Analytics unavailable." }, 503);
  const identifier = username(account.normalized_username || account.handle || "");
  const document = object(result.data?.document);
  const metadata = object(document.metadata);
  const active = document.identityKey === account.platform.toLowerCase() + ":" + identifier ? result.data : null;
  const query = db.from("profile_analytics_requests").select(
    "id,state,snapshot_id,identifier,actor_id,run:ipl_provider_runs(metadata),period:profile_analytics_periods(environment,accepting_requests)",
  )
    .eq("account_id", accountId);
  const pending = requestId ? query.eq("id", requestId) : query.in("state", ["reserved", "dispatching", "uncertain", "received"]);
  const job = await pending.order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (job.error) return reply({ error: "Analytics unavailable." }, 503);
  const config = analyticsConfig();
  const canGenerate = config.enabled && Boolean(workPlatformId(account.platform))
    && Boolean(await analyticsAccess(accountId, "generate"));
  const canonical = object(document.canonical);
  const manual = object(account.field_sources);
  const summary = Object.fromEntries(Object.entries(canonical).filter(([key]) => {
    const column = ({displayName:"profile_display_name",bio:"profile_bio",avatarUrl:"profile_picture_url",verified:"is_verified",followers:"follower_count",following:"following_count",postsCount:"posts_count"} as Record<string,string>)[key];
    const source = manual[column];
    const protectedSource = ["manual", "imported", "oauth"].includes(String(object(source).source ?? source));
    return !protectedSource && !(account.metrics_is_manual_override && ["followers","following","subscribers","postsCount"].includes(key));
  }).map(([key, evidence]) => [key, object(evidence).value]));
  if (active && account.sync_source === "apify") {
    const [phyllo, apify] = await Promise.all([
      db.from("ipl_snapshots").select("fetched_at").eq("id", active.active_snapshot_id).maybeSingle(),
      db.from("ipl_snapshots").select(apifyRefreshProjection).eq("platform_account_id", accountId)
        .eq("provider", "apify").eq("is_latest", true).eq("snapshot_type", "profile").maybeSingle<ApifyRefresh>(),
    ]);
    const refresh = newerApifyRefresh(account, apify.data ?? undefined, phyllo.data?.fetched_at);
    if (refresh) {
      for (const [key, column, apifyKey] of [["followers", "follower_count", "followers"], ["following", "following_count", "following"], ["postsCount", "posts_count", "postsCount"]] as const) {
        const metric = refresh[apifyKey];
        if (!numberFromProvider(metric) || isProtectedAnalyticsField(account, column)) continue;
        summary[key === "followers" && account.platform === "youtube" ? "subscribers" : key] = metric;
      }
    }
  }
  const sourceAudience = Array.isArray(document.audienceDistributions) ? document.audienceDistributions.map(object) : [];
  const topAudience = sourceAudience.filter(row => row.population === "followers" && row.dimension === "countries"
    && typeof row.label === "string" && typeof row.value === "number")
    .sort((left, right) => Number(right.value) - Number(left.value)).slice(0, 3).map(row => row.label);
  return reply({
    view: analyticsReportLink(accountId),
    report: active ? analyticsReportLink(accountId, active.active_snapshot_id) : null,
    history: active ? analyticsReportLink(accountId) + "#history" : null,
    analyzedAt: active ? metadata.generatedAt ?? active.updated_at : null,
    summary: active ? { ...summary, topAudience } : null,
    job: job.data?.identifier === identifier ? {
      id: job.data.id, state: job.data.state, snapshot_id: job.data.snapshot_id, identifier: job.data.identifier,
      approvedPilot: process.env.VERCEL_ENV === "production" && hasApprovedPilot(job.data, access.auth.userId),
    } : null,
    canGenerate,
  });
}

export async function POST(request: Request, { params }: Context) {
  const { accountId } = await params;
  if (!request.headers.get("content-type")?.startsWith("application/json")
    || request.headers.get("sec-fetch-site") === "cross-site") return reply({ error: "Invalid request." }, 400);
  const body = object(await request.json().catch(() => null));
  if (body.intent === "run_approved_pilot") {
    const access = await analyticsAccess(accountId, "admin");
    const config = analyticsConfig();
    if (!access || !isUuid(body.requestId) || process.env.VERCEL_ENV !== "production" || config.environment !== "production"
      || process.env.PHYLLO_GENERATION_ENABLED === "true" || !config.clientId || !config.secret) {
      return reply({ error: "The approved test is unavailable." }, 409);
    }
    const { db, auth, account } = access;
    const job = await db.from("profile_analytics_requests")
      .select("actor_id,state,identifier,platform,work_platform_id,run:ipl_provider_runs(metadata),period:profile_analytics_periods(environment,accepting_requests)")
      .eq("id", body.requestId).eq("account_id", accountId).maybeSingle();
    if (!job.data || job.error || !hasApprovedPilot(job.data, auth.userId) || job.data.platform !== account.platform
      || job.data.work_platform_id !== workPlatformId(account.platform)
      || job.data.identifier !== username(account.normalized_username || account.handle || "")) {
      return reply({ error: "The approved test is unavailable or already used." }, 409);
    }
    const startedAt = new Date().toISOString();
    const claimed = await db.from("profile_analytics_requests").update({ state: "dispatching", dispatched_at: startedAt })
      .eq("id", body.requestId).eq("account_id", accountId).eq("actor_id", auth.userId).eq("state", "reserved")
      .select("id,account_id,identifier,platform,work_platform_id,provider_run_id,free_until").maybeSingle();
    if (!claimed.data || claimed.error) return reply({ error: "The approved test is already used." }, 409);
    const running = await db.from("ipl_provider_runs").update({ status: "running", started_at: startedAt })
      .eq("id", claimed.data.provider_run_id);
    if (running.error) return reply({ error: "The approved request could not be started." }, 503);
    try {
      await dispatchClaimedProfileAnalytics(db, claimed.data, config);
    } catch {
      return reply({ error: "The approved test was submitted. Check the saved status before taking any further action." }, 503);
    }
    return reply({ requestId: claimed.data.id }, 202);
  }
  if (body.intent === "reprocess") {
    const access = await analyticsAccess(accountId, "admin");
    if (!access || !isUuid(body.requestId)) return reply({ error: "Report unavailable." }, 404);
    const result = await access.db.from("profile_analytics_requests")
      .select("id,identifier,work_platform_id,account_id,platform,snapshot:ipl_snapshots!profile_analytics_requests_snapshot_id_fkey(raw_snapshot)")
      .eq("id", body.requestId).eq("account_id", accountId).in("state", ["received", "published"]).maybeSingle();
    if (result.error || !result.data) return reply({ error: "Report unavailable." }, 404);
    try {
      await publishSavedAnalytics(access.db, result.data, (result.data.snapshot as unknown as {raw_snapshot: unknown} | null)?.raw_snapshot);
      return reply({ ok: true });
    } catch {
      return reply({ error: "Saved report could not be reprocessed." }, 409);
    }
  }
  if (body.intent !== "preview" && body.intent !== "confirm") return reply({ error: "Invalid request." }, 400);
  const access = await analyticsAccess(accountId, "generate");
  if (!access || !await analyticsAccess(accountId, "read")) return reply({ error: "Analytics unavailable." }, 404);
  const config = analyticsConfig();
  const { account, auth, db } = access;
  const identifier = username(account.normalized_username || account.handle || "");
  const platformId = workPlatformId(account.platform);
  if (!config.enabled || !platformId || !identifier || identifier.length > 150) {
    return reply({ error: "New analyses are unavailable for this account." }, 409);
  }
  const binding = { actor: auth.userId, account: accountId, identifier, platformId, environment: config.environment };
  if (body.intent === "preview") {
    const now = new Date().toISOString();
    const period = await db.from("profile_analytics_periods").select("id,allocation,external_consumed")
      .eq("environment", config.environment).eq("accepting_requests", true)
      .lte("starts_at", now).gt("ends_at", now).maybeSingle();
    if (period.error || !period.data) return reply({ error: "No verified credit period is open." }, 409);
    const window = await db.rpc("profile_analytics_refresh_deadline", {
      p_environment: config.environment, p_account: accountId, p_work_platform: platformId, p_identifier: identifier,
    });
    if (window.error) return reply({ error: "Credit estimate is unavailable." }, 503);
    const deadline = typeof window.data === "string" ? Date.parse(window.data) : Number.NaN;
    const nowMs = Date.parse(now);
    const maxUnits = deadline > nowMs + 120_000 ? 0 : 1;
    const usage = maxUnits ? await db.rpc("profile_analytics_used_units", {p_period: period.data.id}) : null;
    if (usage && (usage.error || typeof usage.data !== "number")) return reply({ error: "Credit estimate is unavailable." }, 503);
    const exhausted = typeof usage?.data === "number" && usage.data >= period.data.allocation;
    const active = await db.from("creator_dna_accounts").select("active_snapshot_id")
      .eq("platform_account_id", accountId).maybeSingle();
    if (active.error) return reply({ error: "Report history is unavailable." }, 503);
    const token = exhausted ? null : signConfirmation(binding, period.data.id, active.data?.active_snapshot_id ?? null, maxUnits);
    return token || exhausted ? reply({ token, identifier, platform: account.platform, maxUnits,
      windowEnded: deadline <= nowMs, windowClosing: maxUnits === 1 && deadline > nowMs, exhausted,
    }) : reply({ error: "Confirmation is unavailable." }, 503);
  }
  const claim = verifyConfirmation(body.token, binding);
  if (!claim) return reply({ error: "Confirmation expired or the selected account changed." }, 409);
  const result = await db.rpc("reserve_profile_analytics_quoted", {
    p_id: claim.id, p_actor: auth.userId, p_account: accountId,
    p_environment: config.environment, p_work_platform: platformId, p_identifier: identifier, p_period: claim.period, p_base_snapshot: claim.baseSnapshot,
    p_max_units: claim.maxUnits,
  });
  return result.error ? reply({
    error: result.error.message === "allocation_exhausted" ? "The premium allowance is exhausted." :
      result.error.message === "credit_quote_changed" ? "The credit estimate changed. Cancel and preview the analysis again." : "The analysis could not be reserved.",
  }, 409) : reply({ requestId: result.data }, 202);
}
