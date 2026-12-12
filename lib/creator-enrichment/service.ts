import { refreshedManualCategories } from "@/lib/creators/manual-categories";
/**
 * Creator enrichment service — the merge engine that the worker executes.
 *
 * Responsibilities (spec §11, §2.C, §3):
 *  - Enforce the 30-day freshness skip (unless forced).
 *  - Call Apify per platform account (reusing the shared Apify contract).
 *  - Merge results with MANUAL PROTECTION + per-field TRANSPARENCY sources.
 *  - Persist enriched fields + creator-level orchestration metadata.
 *  - Write an audit run row for every outcome (including skips & failures).
 *
 * Demographics are intentionally NOT written here: Apify does not provide
 * audience demographics, and we NEVER invent them. Columns stay NULL with
 * demographic_source='unavailable' until a real provider (Modash/HypeAuditor/
 * CreatorIQ) is wired in — which needs no schema change.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { normalizeSocialPlatform } from "@/lib/social/normalize-platform";
import { buildCanonicalProfileUrl, ENRICHABLE_PLATFORMS } from "@/lib/social/platforms";

import { mergeContactLinks } from "@/lib/creators/contact-info";
import { persistInfluencerPlatformAvatarDetailed } from "@/lib/performance/metrics-collector/persist";
import { isUsableAvatarUrl, normalizeAvatarSource } from "@/lib/performance/avatar-sync-policy";
import { persistCreatorPrimaryIdentity } from "@/lib/creators/persist-primary-avatar";

import {
  inferCategoriesFromProfileSignals,
  mergeInferredCategories,
} from "./category-inference";
import {
  countryWritePayload,
  mergeCountryCodes,
  persistCountryFromApifyProfile,
  persistInfluencerCountryFields,
} from "@/lib/creators/country-persistence";
import {
  hasResolvedCountry,
  hasUsableFollowerCount,
  isProfileIdentityCommerciallyReady,
  resolveCountryAvailabilityAfterDetails,
  type CountryAvailability,
} from "@/lib/discovery/enrichment-staging";
import { fetchProfileWithIpl } from "@/lib/intelligence-persistence";
import { bridgeSnapshotToCreatorDna } from "@/lib/intelligence-persistence/services/dna-bridge";
import { writeEnrichmentRun } from "./audit";
import {
  canEnqueueCreatorEnrichment,
  creatorEnrichmentDisabledMessage,
  type EnrichmentScope,
} from "./enabled";
import {
  createEmptyManualRefreshTrace,
  type ManualRefreshExecutionTrace,
} from "./manual-refresh-execution-trace";
import { logManualRefreshTrace } from "./manual-refresh-trace";
import { decideEnrichment, computeNextRefreshAt } from "./policy";
import { shouldIncludeApifyProfilePosts } from "./apify-fetch-policy";
import { resolveApifyAvatarPersistOptions } from "./enrichment-avatar-policy";
import { syncEnrichmentAvatarToStorage } from "./enrichment-avatar-storage";
import { storeRecentPublicationThumbnails } from "./enrichment-publication-thumbnails";
import { mergeSourcedFields, type IncomingField } from "./merge";
import { enrichmentUpdatedMeaningfulFields } from "./enrichment-metrics";
import { accountsHaveUsableBaselineData, accountHasUsableBaselineData } from "./preview-baseline";
import {
  classifyRefreshFailureStage,
  type RefreshFailureStage,
} from "./refresh-failure-stage";
import {
  recentPublicationsLackThumbnails,
} from "@/lib/creators/recent-publication-thumb";
import { mergeCreatorRecentPublications } from "@/lib/creators/publication-evidence";
import { loadCreatorIntelligenceBundle } from "@/lib/enterprise-creator-intelligence";
import { getMetricsCollectorEnv } from "@/lib/performance/metrics-collector/config";
import { apifyProfileActorIdForPlatform } from "@/lib/performance/metrics-collector/providers/apify-input";
import type {
  CreatorEnrichmentJobPayload,
  CreatorEnrichmentResult,
  FieldSource,
  FieldSourceMap,
  ApifyProfileData,
} from "./types";
import { randomUUID } from "node:crypto";

type AnySupabase = SupabaseClient;

type PlatformAccountRow = {
  id: string;
  platform: string;
  handle: string | null;
  username: string | null;
  profile_url: string | null;
  profile_display_name: string | null;
  profile_bio: string | null;
  following_count: number | null;
  posts_count: number | null;
  follower_count: number | null;
  engagement_rate: number | null;
  avg_views: number | null;
  avg_likes: number | null;
  avg_comments: number | null;
  is_verified: boolean | null;
  audience_country: string | null;
  hashtags: string[] | null;
  mentions: string[] | null;
  interest_categories: string[] | null;
  recent_publications: ApifyProfileData["recentPublications"] | null;
  contact_email: string | null;
  contact_phone: string | null;
  contact_links: string[] | null;
  metrics_is_manual_override: boolean | null;
  field_sources: FieldSourceMap | null;
  profile_picture_url: string | null;
  avatar_source: string | null;
  metadata: Record<string, unknown> | null;
  last_synced_at?: string | null;
  metrics_last_synced_at?: string | null;
};

const APIFY: FieldSource = "apify";

const APIFY_METRIC_FIELDS = [
  "follower_count",
  "engagement_rate",
  "avg_views",
  "avg_likes",
  "avg_comments",
  "following_count",
  "posts_count",
] as const;

// An explicit refresh must be able to replace stale imported publication lists
// just like it replaces imported follower and engagement metrics. Keep manual
// values protected; mergeCreatorRecentPublications preserves historical posts.
const APIFY_MANUAL_REFRESH_FIELDS = [
  ...APIFY_METRIC_FIELDS,
  "recent_publications",
] as const;

const SCOPE_FIELDS: Record<Exclude<EnrichmentScope, "all">, readonly string[]> = {
  avatar: ["profile_picture_url"],
  metrics: [
    ...APIFY_METRIC_FIELDS,
    "recent_publications",
    "hashtags",
    "mentions",
    "audience_country",
    "interest_categories",
    "audience_interests",
  ],
  profile: [
    "profile_display_name",
    "profile_bio",
    "contact_email",
    "contact_phone",
    "contact_links",
    "is_verified",
    "hashtags",
    "mentions",
    "recent_publications",
  ],
  audience: ["audience_country", "audience_interests"],
  categories: ["interest_categories", "categories", "ai_categories", "brand_fit_categories", "niche"],
};

function scopeAllowsField(scope: EnrichmentScope | undefined, field: string): boolean {
  const resolved = scope ?? "all";
  if (resolved === "all") return true;
  return SCOPE_FIELDS[resolved].includes(field);
}

function filterIncomingByScope(
  incoming: IncomingField[],
  scope: EnrichmentScope | undefined
): IncomingField[] {
  return incoming.filter((item) => scopeAllowsField(scope, item.field));
}

function logCreatorEnrichment(event: string, data: Record<string, unknown>): void {
  console.log(`[creator-enrichment:service] ${event}`, JSON.stringify(data));
}

/** Legacy imports may only set metrics_is_manual_override — treat as manual lock. */
function resolveAccountFieldSources(account: PlatformAccountRow): FieldSourceMap {
  const sources: FieldSourceMap = { ...(account.field_sources ?? {}) };
  if (!account.metrics_is_manual_override) return sources;

  for (const field of APIFY_METRIC_FIELDS) {
    const value = account[field];
    if (value != null && sources[field] == null) {
      sources[field] = "manual";
    }
  }
  return sources;
}

function accountExistingValues(account: PlatformAccountRow): Record<string, unknown> {
  const metadata = (account.metadata ?? {}) as Record<string, unknown>;
  return {
    profile_display_name: account.profile_display_name,
    profile_bio: account.profile_bio,
    following_count: account.following_count,
    posts_count: account.posts_count,
    follower_count: account.follower_count,
    engagement_rate: account.engagement_rate,
    avg_views: account.avg_views,
    avg_likes: account.avg_likes,
    avg_comments: account.avg_comments,
    is_verified: account.is_verified,
    audience_country: account.audience_country,
    hashtags: account.hashtags,
    mentions: account.mentions,
    interest_categories: account.interest_categories,
    audience_interests: metadata.audience_interests,
    categories: metadata.categories,
    ai_categories: metadata.ai_categories,
    brand_fit_categories: metadata.brand_fit_categories,
    niche: metadata.niche,
    recent_publications: account.recent_publications,
    contact_email: account.contact_email,
    contact_phone: account.contact_phone,
    contact_links: account.contact_links,
  };
}

const ENRICHABLE_PLATFORM_SET = new Set<string>(ENRICHABLE_PLATFORMS);

function profileUrlFor(account: PlatformAccountRow): string | null {
  if (account.profile_url?.trim()) return account.profile_url.trim();
  const platformKey = normalizeSocialPlatform(account.platform);
  const username = account.username?.trim() || account.handle?.trim();
  if (username && platformKey) {
    return buildCanonicalProfileUrl(platformKey, username.replace(/^@/, ""));
  }
  return null;
}

function dedupePlatformAccountsForEnrichment(
  accounts: PlatformAccountRow[]
): PlatformAccountRow[] {
  const seen = new Set<string>();
  const deduped: PlatformAccountRow[] = [];

  for (const account of accounts) {
    const platformKey = normalizeSocialPlatform(account.platform) ?? account.platform;
    const handle = (account.username ?? account.handle ?? "")
      .replace(/^@+/, "")
      .trim()
      .toLowerCase();
    const key = handle ? `${platformKey}:${handle}` : `id:${account.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(account);
  }

  return deduped;
}

/** Run a single enrichment job end-to-end. Throws only on unexpected DB errors. */
/**
 * Enrichment merge engine — worker and inline refresh execution.
 *
 * Do not call from UI features or server actions.
 * Use {@link executeCreatorMetricsRefresh} or {@link refreshCreatorMetrics} instead.
 */
export async function runCreatorEnrichment(
  supabase: AnySupabase,
  payload: CreatorEnrichmentJobPayload,
  options?: { attempt?: number; jobId?: string | null }
): Promise<CreatorEnrichmentResult> {
  const startedAt = new Date().toISOString();
  const startedMs = Date.now();
  const attempt = options?.attempt ?? 1;
  const refreshId = randomUUID();
  const executionTrace: ManualRefreshExecutionTrace = createEmptyManualRefreshTrace({
    refreshId,
    creatorId: payload.influencerId,
    startedAt,
  });

  const { data: creator, error: creatorError } = await supabase
    .from("influencers")
    .select(
      "id, last_enriched_at, field_sources, profile_data_version, categories, country_code, country_codes, city, metadata, notes"
    )
    .eq("id", payload.influencerId)
    .maybeSingle();

  if (creatorError) throw new Error(creatorError.message);
  if (!creator) {
    return {
      ok: false,
      status: "failed",
      message: "Creator not found.",
      fieldsUpdated: [],
    };
  }

  const creatorRow = creator as {
    id: string;
    last_enriched_at: string | null;
    field_sources: FieldSourceMap | null;
    profile_data_version: number | null;
    categories: string[] | null;
    country_code: string | null;
    country_codes?: string[] | null;
    city: string | null;
    metadata: Record<string, unknown> | null;
    notes: string | null;
  };

  const scope = payload.scope ?? "all";
  logManualRefreshTrace("refresh_requested", {
    influencerId: payload.influencerId,
    trigger: payload.trigger,
    scope,
    force: Boolean(payload.force),
    dataSource: payload.dataSource ?? "live_apify",
    jobId: options?.jobId ?? null,
    attempt,
    lastEnrichedAt: creatorRow.last_enriched_at,
  });

  const gate = canEnqueueCreatorEnrichment({ trigger: payload.trigger, scope });
  if (!gate.allowed) {
    const skippedReason = gate.reason ?? creatorEnrichmentDisabledMessage();
    const restoredStatus: CreatorEnrichmentResult["status"] = creatorRow.last_enriched_at
      ? "enriched"
      : "never";

    logManualRefreshTrace("freshness_decision", {
      influencerId: payload.influencerId,
      stage: "enqueue_gate",
      skip: true,
      reason: skippedReason,
      force: Boolean(payload.force),
    });

    await supabase
      .from("influencers")
      .update({ enrichment_status: restoredStatus } as never)
      .eq("id", payload.influencerId);

    logCreatorEnrichment("Skipped enrichment (gate)", {
      influencerId: payload.influencerId,
      trigger: payload.trigger,
      scope,
      restoredStatus,
    });
    executionTrace.finalStatus = "skipped";
    executionTrace.failureReason = skippedReason;
    executionTrace.completedAt = new Date().toISOString();
    executionTrace.durationMs = Date.now() - startedMs;
    await writeEnrichmentRun(supabase, {
      influencerId: payload.influencerId,
      discoveredProfileId: payload.discoveredProfileId,
      trigger: payload.trigger,
      priority: payload.priority,
      status: "skipped",
      forced: Boolean(payload.force),
      skippedReason,
      attempt,
      jobId: options?.jobId ?? null,
      requestedBy: payload.requestedBy,
      startedAt,
      completedAt: executionTrace.completedAt,
      refreshId,
      executionTrace,
    });
    return {
      ok: true,
      status: "skipped",
      message: skippedReason,
      fieldsUpdated: [],
      skippedReason,
    };
  }

  const preferCachedSnapshot = payload.dataSource === "cached_snapshot";

  // ---- 30-day freshness skip (spec §2.C) -----------------------------------
  if (!preferCachedSnapshot) {
    const decision = decideEnrichment({
      lastEnrichedAt: creatorRow.last_enriched_at,
      force: payload.force,
    });
    logManualRefreshTrace("freshness_decision", {
      influencerId: payload.influencerId,
      stage: "runCreatorEnrichment_policy",
      skip: decision.skip,
      reason: decision.skip ? decision.reason : "stale_or_forced",
      force: Boolean(payload.force),
      lastEnrichedAt: creatorRow.last_enriched_at,
    });
    if (decision.skip) {
      const restoredStatus: CreatorEnrichmentResult["status"] = creatorRow.last_enriched_at
        ? "enriched"
        : "never";

      await supabase
        .from("influencers")
        .update({ enrichment_status: restoredStatus } as never)
        .eq("id", payload.influencerId);

      logCreatorEnrichment("Skipped enrichment (freshness policy)", {
        influencerId: payload.influencerId,
        fallbackReason: decision.reason,
        force: Boolean(payload.force),
        restoredStatus,
      });
      logManualRefreshTrace("enrichment_outcome", {
        influencerId: payload.influencerId,
        status: "skipped",
        apifyCalled: false,
        reason: decision.reason,
        note: "Freshness skip sets enrichment_status restored; UI maps skipped→completed",
      });
      executionTrace.finalStatus = "skipped";
      executionTrace.failureReason = decision.reason;
      executionTrace.completedAt = new Date().toISOString();
      executionTrace.durationMs = Date.now() - startedMs;
      await writeEnrichmentRun(supabase, {
        influencerId: payload.influencerId,
        discoveredProfileId: payload.discoveredProfileId,
        trigger: payload.trigger,
        priority: payload.priority,
        status: "skipped",
        forced: Boolean(payload.force),
        skippedReason: decision.reason,
        attempt,
        jobId: options?.jobId ?? null,
        requestedBy: payload.requestedBy,
        startedAt,
        completedAt: executionTrace.completedAt,
        refreshId,
        executionTrace,
      });
      return {
        ok: true,
        status: "skipped",
        message: decision.reason,
        fieldsUpdated: [],
        skippedReason: decision.reason,
      };
    }
  }

  // Mark collecting (DB: running).
  await supabase
    .from("influencers")
    .update({ enrichment_status: "running" } as never)
    .eq("id", payload.influencerId);

  await writeEnrichmentRun(supabase, {
    influencerId: payload.influencerId,
    discoveredProfileId: payload.discoveredProfileId,
    trigger: payload.trigger,
    priority: payload.priority,
    status: "running",
    forced: Boolean(payload.force),
    attempt: options?.attempt ?? 1,
    jobId: options?.jobId ?? null,
    requestedBy: payload.requestedBy,
    startedAt,
    refreshId,
  });

  const { data: accountsData, error: accountsError } = await supabase
    .from("influencer_platform_accounts")
    .select(
      "id, platform, handle, username, profile_url, profile_display_name, profile_bio, following_count, posts_count, follower_count, engagement_rate, avg_views, avg_likes, avg_comments, is_verified, audience_country, hashtags, mentions, interest_categories, recent_publications, contact_email, contact_phone, contact_links, metrics_is_manual_override, field_sources, profile_picture_url, avatar_source, metadata, last_synced_at, metrics_last_synced_at"
    )
    .eq("influencer_id", payload.influencerId);

  if (accountsError) throw new Error(accountsError.message);
  const linkedAccounts = (accountsData ?? []) as PlatformAccountRow[];
  const selectedIds = payload.platformAccountIds ??
    (payload.platformAccountId ? [payload.platformAccountId] : null);
  const selectedAccounts = selectedIds
    ? linkedAccounts.filter((account) => selectedIds.includes(account.id))
    : linkedAccounts;
  const accounts = dedupePlatformAccountsForEnrichment(selectedAccounts);

  const allFieldsUpdated: string[] = [];
  let anyApifyAvailable = false;
  let anySuccess = false;
  let topFollowers = selectedIds
    ? linkedAccounts.reduce((max, account) => selectedIds.includes(account.id)
      ? max
      : Math.max(max, account.follower_count ?? 0), 0)
    : 0;
  let lastApifyRunId: string | null = null;
  const errors: string[] = [];
  const freshProviderCategories: string[] = [];
  let rollupInfluencerCategories = [...(creatorRow.categories ?? [])];
  let rollupCountryCodes = mergeCountryCodes(
    creatorRow.country_codes,
    creatorRow.country_code
  );
  const { forceSync: forceAvatarSync, forceAvatarReplace } = resolveApifyAvatarPersistOptions({
    scope,
    force: payload.force,
    bypassMetricsManualOverride: payload.bypassMetricsManualOverride,
    forceAvatarReplace: payload.forceAvatarReplace,
  });
  const forceInterestReplace =
    scopeAllowsField(scope, "categories") && Boolean(payload.forceInterestReplace);

  logCreatorEnrichment("Enrichment job started", {
    influencerId: payload.influencerId,
    trigger: payload.trigger,
    force: Boolean(payload.force),
    dataSource: preferCachedSnapshot ? "cached_snapshot" : "live_apify",
    forceAvatarSync,
    forceAvatarReplace,
    forceInterestReplace,
  });

  let apifyActorStarted = false;
  let apifyActorCompleted = false;
  let cachedMetricsReused = false;

  for (const account of accounts) {
    const profileUrl = profileUrlFor(account);
    const platformKey = normalizeSocialPlatform(account.platform);
    const username = account.username ?? account.handle;

    if (!profileUrl || !platformKey || !ENRICHABLE_PLATFORM_SET.has(platformKey)) {
      logCreatorEnrichment("Skipped platform account", {
        influencerId: payload.influencerId,
        platform: account.platform,
        platformKey,
        username,
        fallbackReason: !profileUrl
          ? "Missing profile URL or username."
          : "Unsupported platform for Apify enrichment.",
      });
      logManualRefreshTrace("provider_selected", {
        influencerId: payload.influencerId,
        platform: account.platform,
        selected: false,
        reason: !profileUrl
          ? "missing_profile_url"
          : "unsupported_platform",
      });
      continue;
    }

    const iplForce = preferCachedSnapshot ? false : Boolean(payload.force);
    logManualRefreshTrace("provider_selected", {
      influencerId: payload.influencerId,
      platform: platformKey,
      selected: true,
      provider: preferCachedSnapshot ? "ipl_cache_preferred" : "apify_via_ipl",
      force: iplForce,
      preferCachedSnapshot,
    });

    logCreatorEnrichment("Fetching Apify profile", {
      influencerId: payload.influencerId,
      platform: platformKey,
      username,
      profileUrl,
    });

    const fetched = await fetchProfileWithIpl(supabase, {
      cacheOnly: preferCachedSnapshot,
      influencerId: payload.influencerId,
      platformAccountId: account.id,
      discoveredProfileId: payload.discoveredProfileId,
      platform: platformKey,
      username,
      profileUrl,
      force: iplForce,
      followerCount: account.follower_count,
      deferDnaBridge: true,
      includePosts: shouldIncludeApifyProfilePosts(scope),
      auditMetadata: {
        trigger: payload.trigger,
        jobId: options?.jobId ?? null,
        requestedBy: payload.requestedBy ?? null,
        manualRefreshDataSource: preferCachedSnapshot ? "cached_snapshot" : "live_apify",
      },
    });

    if (preferCachedSnapshot && fetched.ok && !fetched.cacheHit) {
      logCreatorEnrichment("Cached manual refresh missed IPL snapshot", {
        influencerId: payload.influencerId,
        platform: platformKey,
        username,
      });
      errors.push(`${platformKey}: Cached snapshot unavailable at refresh time.`);
      continue;
    }

    if (!fetched.ok) {
      logCreatorEnrichment("Apify fetch failed", {
        influencerId: payload.influencerId,
        platform: platformKey,
        username,
        available: fetched.available,
        fallbackReason: fetched.reason,
        iplProviderRunId: fetched.providerRunId,
      });
      logManualRefreshTrace("enrichment_outcome", {
        influencerId: payload.influencerId,
        platform: platformKey,
        fetchOk: false,
        reason: fetched.reason,
        available: fetched.available,
        cacheHit: false,
      });
      const stage = classifyRefreshFailureStage(fetched.reason);
      if (stage === "budget_verification") {
        executionTrace.budgetVerification = {
          allowed: false,
          code: "usage_unverified_or_exhausted",
          reason: fetched.reason,
        };
      }
      executionTrace.platforms = [
        ...(executionTrace.platforms ?? []),
        {
          platform: platformKey,
          ok: false,
          reason: fetched.reason,
        },
      ];
      if (!executionTrace.failureStage) {
        executionTrace.failureStage = stage;
        executionTrace.failureReason = fetched.reason;
      }
      const avatarSource = normalizeAvatarSource(account.avatar_source);
      if (
        avatarSource === "uploaded" &&
        isUsableAvatarUrl(account.profile_picture_url)
      ) {
        console.log(
          `[avatar] preserving uploaded avatar after failed enrichment influencer=${payload.influencerId} platform=${platformKey} username=${username ?? "unknown"}`
        );
      }
      // Always surface block reasons (budget/token/actor). available=false used to
      // drop the error and soft-succeed as "partial", which made live Refresh look OK.
      errors.push(`${platformKey}: ${fetched.reason}`);
      if (fetched.available) {
        anyApifyAvailable = true;
      }
      continue;
    }

    if (fetched.cacheHit) {
      cachedMetricsReused = true;
      logCreatorEnrichment("IPL cache hit", {
        influencerId: payload.influencerId,
        platform: platformKey,
        snapshotId: fetched.snapshotId,
        providerRunId: fetched.providerRunId,
      });
      logManualRefreshTrace("cached_metrics_reused", {
        influencerId: payload.influencerId,
        platform: platformKey,
        snapshotId: fetched.snapshotId,
        providerRunId: fetched.providerRunId,
        source: fetched.source,
        force: iplForce,
      });
      executionTrace.snapshotId = fetched.snapshotId ?? executionTrace.snapshotId;
      executionTrace.platforms = [
        ...(executionTrace.platforms ?? []),
        {
          platform: platformKey,
          ok: true,
          snapshotId: fetched.snapshotId ?? null,
          reason: "cache_hit",
        },
      ];
    } else if (fetched.ok) {
      apifyActorStarted = true;
      apifyActorCompleted = true;
      executionTrace.budgetVerification = {
        allowed: true,
        code: "ok",
        reason: "Apify daily budgets verified.",
      };
      executionTrace.actorId =
        apifyProfileActorIdForPlatform(platformKey, getMetricsCollectorEnv()) ??
        executionTrace.actorId;
      executionTrace.externalRunId =
        fetched.data.apifyRunId ?? executionTrace.externalRunId;
      executionTrace.snapshotId = fetched.snapshotId ?? executionTrace.snapshotId;
      executionTrace.platforms = [
        ...(executionTrace.platforms ?? []),
        {
          platform: platformKey,
          ok: true,
          snapshotId: fetched.snapshotId ?? null,
          externalRunId: fetched.data.apifyRunId ?? null,
        },
      ];
      logManualRefreshTrace("apify_actor_completed", {
        influencerId: payload.influencerId,
        platform: platformKey,
        snapshotId: fetched.snapshotId,
        providerRunId: fetched.providerRunId,
        apifyRunId: fetched.data.apifyRunId ?? null,
        source: fetched.source,
      });
    }

    anyApifyAvailable = true;
    const data = fetched.data;
    lastApifyRunId = data.apifyRunId ?? lastApifyRunId;

    const inferredCategories = inferCategoriesFromProfileSignals({
      bio: data.bio,
      hashtags: data.hashtags,
      mentions: data.mentions,
      extraTerms: data.categories,
      displayName: data.displayName,
      handle: username,
    });
    const accountCountryWrite = persistCountryFromApifyProfile({
      existingCountryCode: rollupCountryCodes[0] ?? creatorRow.country_code,
      existingCountryCodes: rollupCountryCodes,
      audienceCountry: data.audienceCountry,
      platformAudienceCountry: account.audience_country,
      bio: data.bio,
      fallbackBio: account.profile_bio,
      displayName: data.displayName ?? account.profile_display_name,
      city: creatorRow.city,
      handle: username,
      hashtags: data.hashtags,
      mentions: data.mentions,
    });
    if (accountCountryWrite) {
      rollupCountryCodes = accountCountryWrite.country_codes;
    }
    const resolvedAudienceCountry = accountCountryWrite?.country_code ?? null;
    const enrichedInterestCategories = mergeInferredCategories(
      data.categories,
      inferredCategories
    );

    const mergedPublications = mergeCreatorRecentPublications(
      account.recent_publications,
      data.recentPublications,
      undefined,
      { refresh: true }
    );

    const incoming: IncomingField[] = [
      { field: "profile_display_name", value: data.displayName, source: APIFY },
      { field: "profile_bio", value: data.bio, source: APIFY },
      { field: "following_count", value: data.following, source: APIFY },
      { field: "posts_count", value: data.postsCount, source: APIFY },
      { field: "follower_count", value: data.followers, source: APIFY },
      { field: "engagement_rate", value: data.engagementRate, source: APIFY },
      { field: "avg_views", value: data.avgViews, source: APIFY },
      { field: "avg_likes", value: data.avgLikes, source: APIFY },
      { field: "avg_comments", value: data.avgComments, source: APIFY },
      { field: "is_verified", value: data.isVerified, source: APIFY },
      { field: "audience_country", value: resolvedAudienceCountry, source: APIFY },
      { field: "hashtags", value: data.hashtags, source: APIFY },
      { field: "mentions", value: data.mentions, source: APIFY },
      {
        field: "interest_categories",
        value: enrichedInterestCategories,
        source: APIFY,
      },
      {
        field: "audience_interests",
        value: enrichedInterestCategories.length > 0 ? enrichedInterestCategories : null,
        source: APIFY,
      },
      { field: "recent_publications", value: mergedPublications, source: APIFY },
      { field: "contact_email", value: data.contactEmail, source: APIFY },
      { field: "contact_phone", value: data.contactPhone, source: APIFY },
      {
        field: "contact_links",
        value: data.contactLinks.length > 0 ? data.contactLinks : null,
        source: APIFY,
      },
    ];

    const scopedIncoming = filterIncomingByScope(incoming, scope);

    const mergedContactLinks = mergeContactLinks(
      account.contact_links,
      data.contactLinks
    );
    const contactLinksIncoming = scopedIncoming.find((field) => field.field === "contact_links");
    if (contactLinksIncoming) {
      contactLinksIncoming.value =
        mergedContactLinks.length > 0 ? mergedContactLinks : null;
    }

    const merged = mergeSourcedFields(resolveAccountFieldSources(account), scopedIncoming, {
      existingValues: accountExistingValues(account),
      fillMissingOnly: payload.trigger !== "manual",
      refreshImportedFields:
        payload.trigger === "manual" ? APIFY_MANUAL_REFRESH_FIELDS : [],
      metadata: account.metadata,
      forceInterestReplace,
      enableInterestMerge: true,
    });

    const metadataFields = [
      "audience_interests",
      "categories",
      "ai_categories",
      "brand_fit_categories",
      "niche",
    ] as const;
    const metadataBase = (account.metadata ?? {}) as Record<string, unknown>;
    const metadataPatch: Record<string, unknown> = {};
    for (const field of metadataFields) {
      if (field in merged.updates) {
        metadataPatch[field] = merged.updates[field];
        delete merged.updates[field];
      }
    }
    if (data.avgEngagements != null) {
      metadataPatch.avg_engagements = data.avgEngagements;
    }
    if (data.avgReelsPlays != null) {
      metadataPatch.avg_reels_plays = data.avgReelsPlays;
    }
    if (Object.keys(metadataPatch).length > 0) {
      merged.updates.metadata = { ...metadataBase, ...metadataPatch };
      if (!merged.fieldsUpdated.includes("metadata")) {
        merged.fieldsUpdated.push("metadata");
      }
    }

    const incomingHasThumbnails = data.recentPublications.some((pub) => pub.thumbnail);
    const existingLacksThumbnails = recentPublicationsLackThumbnails(account.recent_publications);
    const shouldForcePublicationRefresh =
      scopeAllowsField(scope, "recent_publications") &&
      !merged.manualProtected.includes("recent_publications") &&
      data.recentPublications.length > 0 &&
      incomingHasThumbnails &&
      (existingLacksThumbnails ||
        Boolean(payload.force) ||
        Boolean(payload.bypassMetricsManualOverride));

    if (shouldForcePublicationRefresh && !merged.fieldsUpdated.includes("recent_publications")) {
      merged.updates.recent_publications = mergedPublications;
      merged.fieldSources.recent_publications = APIFY;
      merged.fieldsUpdated.push("recent_publications");
    }

    if (data.recentPublications.length > 0 && Array.isArray(merged.updates.recent_publications)) {
      merged.updates.recent_publications = await storeRecentPublicationThumbnails(
        supabase,
        account.id,
        mergedPublications
      );
    }

    if (data.recentPublications.length > 0) {
      logCreatorEnrichment("Sample recent publication", {
        influencerId: payload.influencerId,
        platform: platformKey,
        samplePublication: data.recentPublications[0],
      });
    }

    if (merged.fieldsUpdated.length > 0) {
      const nowIso = new Date().toISOString();
      const platformFieldPaths = merged.fieldsUpdated.map((field) => `${platformKey}.${field}`);
      const platformEnrichmentStatus = enrichmentUpdatedMeaningfulFields(platformFieldPaths)
        ? "enriched"
        : "partial";
      const { error: updateError } = await supabase
        .from("influencer_platform_accounts")
        .update({
          ...merged.updates,
          field_sources: merged.fieldSources,
          enrichment_status: platformEnrichmentStatus,
          last_enriched_at: nowIso,
          apify_run_id: data.apifyRunId,
          profile_data_version: ((account as { profile_data_version?: number }).profile_data_version ?? 0) + 1,
          sync_status: "synced",
          sync_source: "apify",
          last_synced_at: nowIso,
          ...(scopeAllowsField(scope, "follower_count")
            ? { metrics_last_synced_at: nowIso }
            : {}),
          updated_at: nowIso,
        } as never)
        .eq("id", account.id);

      if (updateError) {
        errors.push(`${platformKey}: ${updateError.message}`);
      } else {
        if (enrichmentUpdatedMeaningfulFields(platformFieldPaths)) {
          anySuccess = true;
        }
        allFieldsUpdated.push(...platformFieldPaths);
      }
    } else if (accountHasUsableBaselineData(account)) {
      anySuccess = true;
      if (scopeAllowsField(scope, "follower_count")) {
        const syncedAt = new Date().toISOString();
        const { error: syncStampError } = await supabase
          .from("influencer_platform_accounts")
          .update({
            sync_status: "synced",
            sync_source: "apify",
            last_synced_at: syncedAt,
            metrics_last_synced_at: syncedAt,
            updated_at: syncedAt,
          } as never)
          .eq("id", account.id);
        if (syncStampError) errors.push(`${platformKey}: ${syncStampError.message}`);
      }
    }

    if (!preferCachedSnapshot && !fetched.cacheHit && scopeAllowsField(scope, "categories") && data.categories.length > 0) freshProviderCategories.push(...data.categories);
    if (inferredCategories.length > 0) {
      rollupInfluencerCategories = mergeInferredCategories(
        rollupInfluencerCategories,
        inferredCategories
      );
    }

    // Always attempt when Apify returned a photo. Metrics refresh still honors
    // avatar-sync-policy unless scope is avatar/all (forceSync / forceAvatarReplace).
    if (data.profilePictureUrl) {
      const avatarResult = await persistInfluencerPlatformAvatarDetailed(supabase, {
        influencerId: payload.influencerId,
        platform: platformKey,
        profilePictureUrl: data.profilePictureUrl,
        source: "apify",
        forceSync: forceAvatarSync,
        forceAvatarReplace,
        allowUploadedProviderReplace: payload.trigger === "manual",
        logSkips: false,
      });

      const { data: avatarRow } = await supabase
        .from("influencer_platform_accounts")
        .select("profile_picture_url, avatar_source, avatar_last_synced_at")
        .eq("id", account.id)
        .maybeSingle();

      logCreatorEnrichment("Avatar persist result", {
        influencerId: payload.influencerId,
        platform: platformKey,
        username,
        apifyProfilePictureUrl: data.profilePictureUrl,
        forceSync: forceAvatarSync,
        saved: avatarResult.saved,
        skipReason: avatarResult.saved ? undefined : avatarResult.reason,
        dbProfilePictureUrl:
          (avatarRow as { profile_picture_url?: string | null } | null)?.profile_picture_url ??
          null,
        dbAvatarSource:
          (avatarRow as { avatar_source?: string | null } | null)?.avatar_source ?? null,
      });

      if (avatarResult.saved) {
        allFieldsUpdated.push(`${platformKey}.profile_picture_url`);
      }

      const avatarUrlForStorage =
        (avatarRow as { profile_picture_url?: string | null } | null)?.profile_picture_url?.trim() ||
        data.profilePictureUrl.trim();
      if (avatarUrlForStorage && username) {
        const storageResult = await syncEnrichmentAvatarToStorage(supabase, {
          influencerId: payload.influencerId,
          platformAccountId: account.id,
          platform: platformKey,
          username,
          providerAvatarUrl: avatarUrlForStorage,
        });

        logCreatorEnrichment("Avatar storage sync", {
          influencerId: payload.influencerId,
          platform: platformKey,
          username,
          uploaded: storageResult.uploaded,
          reason: storageResult.uploaded ? undefined : storageResult.reason,
          url: storageResult.uploaded ? storageResult.url : undefined,
        });

        if (storageResult.uploaded) {
          allFieldsUpdated.push(`${platformKey}.profile_picture_url`);
        }
      }
    } else {
      console.log(
        `[avatar] provider returned empty avatar influencer=${payload.influencerId} platform=${platformKey} username=${username ?? "unknown"}`
      );
      const avatarSource = normalizeAvatarSource(account.avatar_source);
      if (
        avatarSource === "uploaded" &&
        isUsableAvatarUrl(account.profile_picture_url)
      ) {
        console.log(
          `[avatar] preserving uploaded avatar after failed enrichment influencer=${payload.influencerId} platform=${platformKey} username=${username ?? "unknown"}`
        );
      }
      logCreatorEnrichment("Avatar persist skipped", {
        influencerId: payload.influencerId,
        platform: platformKey,
        username,
        reason: "apify_profile_picture_missing",
      });
    }

    if ((data.followers ?? 0) > topFollowers) topFollowers = data.followers ?? 0;

    if (fetched.snapshotId) {
      const { data: avatarRowForDna } = await supabase
        .from("influencer_platform_accounts")
        .select("profile_picture_url")
        .eq("id", account.id)
        .maybeSingle();

      const avatarUrlOverride =
        (avatarRowForDna as { profile_picture_url?: string | null } | null)
          ?.profile_picture_url?.trim() || data.profilePictureUrl?.trim() || null;

      const bridgeResult = await bridgeSnapshotToCreatorDna(supabase, fetched.snapshotId, {
        avatarUrlOverride,
      });

      executionTrace.dnaUpdate = {
        attempted: true,
        ok: bridgeResult.ok,
        message: bridgeResult.message,
      };

      if (bridgeResult.ok) {
        logCreatorEnrichment("DNA bridge completed", {
          influencerId: payload.influencerId,
          platform: platformKey,
          snapshotId: fetched.snapshotId,
          avatarUrlOverride: avatarUrlOverride ? "set" : "none",
        });

        // Verify ECI can load from post-DNA facts (regeneration / freshness check).
        executionTrace.eciUpdate = {
          attempted: true,
          ok: null,
          message: null,
        };
        try {
          const eci = await loadCreatorIntelligenceBundle(supabase, {
            influencerId: payload.influencerId,
          });
          executionTrace.eciUpdate = {
            attempted: true,
            ok: Boolean(eci),
            message: eci ? "loadCreatorIntelligenceBundle ok" : "empty bundle",
          };
        } catch (eciError) {
          const message =
            eciError instanceof Error ? eciError.message : "ECI load failed";
          executionTrace.eciUpdate = {
            attempted: true,
            ok: false,
            message,
          };
          errors.push(`${platformKey}: ECI — ${message}`);
          if (!executionTrace.failureStage) {
            executionTrace.failureStage = "eci_generation";
            executionTrace.failureReason = message;
          }
        }
      } else {
        logCreatorEnrichment("DNA bridge failed", {
          influencerId: payload.influencerId,
          platform: platformKey,
          snapshotId: fetched.snapshotId,
          message: bridgeResult.message,
        });
        errors.push(`${platformKey}: DNA bridge — ${bridgeResult.message}`);
        if (!executionTrace.failureStage) {
          executionTrace.failureStage = "dna_enrichment";
          executionTrace.failureReason = bridgeResult.message;
        }
      }
    }
  }

  // ---- Persist creator-level orchestration metadata ------------------------
  const completedAt = new Date().toISOString();
  const hasBaselinePreview = accountsHaveUsableBaselineData(accounts);
  const hasMeaningfulMetrics =
    topFollowers > 0 ||
    enrichmentUpdatedMeaningfulFields(allFieldsUpdated) ||
    accounts.some((account) => (account.follower_count ?? 0) > 0);
  const effectiveSuccess = anySuccess && (hasMeaningfulMetrics || hasBaselinePreview);

  let finalStatus: CreatorEnrichmentResult["status"] = effectiveSuccess
    ? allFieldsUpdated.length > 0 && enrichmentUpdatedMeaningfulFields(allFieldsUpdated)
      ? "enriched"
      : "partial"
    : anyApifyAvailable
      ? hasBaselinePreview
        ? "partial"
        : "failed"
      : hasBaselinePreview
        ? "partial"
        : "skipped";

  // Live Apify refresh must not report success when no actor ran and fetches failed
  // (daily budget 0, missing token, etc.). Soft "partial/skipped" hid the real block.
  if (
    !preferCachedSnapshot &&
    !apifyActorCompleted &&
    !cachedMetricsReused &&
    !anySuccess &&
    errors.length > 0
  ) {
    finalStatus = "failed";
  }

  // No meaningful field updates after a live Apify pass that completed.
  if (
    !preferCachedSnapshot &&
    apifyActorCompleted &&
    finalStatus !== "failed" &&
    !enrichmentUpdatedMeaningfulFields(allFieldsUpdated)
  ) {
    if (!executionTrace.failureStage) {
      executionTrace.failureStage = "no_profile_changes";
      executionTrace.failureReason = "Live Apify refresh completed without meaningful field updates.";
    }
  }

  const failureStage: RefreshFailureStage | null =
    finalStatus === "failed" || executionTrace.failureStage
      ? classifyRefreshFailureStage(
          errors.join("; ") || executionTrace.failureReason,
          executionTrace.failureStage
        )
      : null;

  if (failureStage) {
    executionTrace.failureStage = failureStage;
    executionTrace.failureReason =
      executionTrace.failureReason ??
      (errors.length > 0 ? errors.join("; ") : null);
  }

  executionTrace.finalStatus = finalStatus;
  executionTrace.externalRunId = lastApifyRunId ?? executionTrace.externalRunId;
  executionTrace.completedAt = completedAt;
  executionTrace.durationMs = Date.now() - startedMs;

  const manualCategoryRefresh = creatorRow.metadata?.categories_manual === true;
  if (manualCategoryRefresh) rollupInfluencerCategories = refreshedManualCategories(creatorRow.categories ?? [], freshProviderCategories);

  const influencerCategoriesChanged =
    JSON.stringify(rollupInfluencerCategories) !==
    JSON.stringify(creatorRow.categories ?? []);

  const countryWrite = persistInfluencerCountryFields({
    incomingCodes: [rollupCountryCodes],
    preferredPrimary: rollupCountryCodes[0],
  });

  const resolvedCountryCodes = mergeCountryCodes(
    countryWrite?.country_codes,
    countryWrite?.country_code,
    creatorRow.country_codes,
    creatorRow.country_code,
    rollupCountryCodes
  );
  const audienceCountries = linkedAccounts
    .map((account) => account.audience_country)
    .filter((value): value is string => Boolean(value?.trim()));
  const profileDetailsSatisfied =
    hasUsableFollowerCount(topFollowers) ||
    linkedAccounts.some((account) => hasUsableFollowerCount(account.follower_count));
  const previousAvailability = (creatorRow.metadata?.country_availability ??
    "unknown") as CountryAvailability;
  const countryAvailability = resolveCountryAvailabilityAfterDetails({
    profileDetailsSatisfied: profileDetailsSatisfied && anyApifyAvailable,
    hasCountry: hasResolvedCountry({
      countryCode: resolvedCountryCodes[0] ?? null,
      countryCodes: resolvedCountryCodes,
      audienceCountry: audienceCountries[0] ?? null,
    }),
    previousAvailability,
  });
  const identityReady = isProfileIdentityCommerciallyReady({
    platform: "instagram",
    followers: topFollowers,
    audienceCountry: audienceCountries[0] ?? null,
    countryCode: resolvedCountryCodes[0] ?? null,
    countryCodes: resolvedCountryCodes,
    profileDetailsSatisfied,
    countryAvailability,
  });

  // Do not promote to final enriched while required profile identity is incomplete.
  if (finalStatus === "enriched" && !identityReady) {
    finalStatus = "awaiting_profile_details";
  }
  executionTrace.finalStatus = finalStatus;

  logManualRefreshTrace("enrichment_outcome", {
    influencerId: payload.influencerId,
    finalStatus,
    force: Boolean(payload.force),
    dataSource: preferCachedSnapshot ? "cached_snapshot" : "live_apify",
    apifyActorStarted,
    apifyActorCompleted,
    cachedMetricsReused,
    anyApifyAvailable,
    anySuccess,
    effectiveSuccess,
    lastApifyRunId,
    fieldsUpdatedCount: allFieldsUpdated.length,
    errorCount: errors.length,
    refreshId,
    failureStage: executionTrace.failureStage,
    note: "UI maps enriched|partial|skipped → syncStatus completed; toast uses request dataSource intent",
  });

  const nextMetadata = {
    ...(creatorRow.metadata ?? {}),
    categories_manual: manualCategoryRefresh && refreshedManualCategories([], freshProviderCategories).length === 0,
    country_availability: countryAvailability,
    last_manual_refresh: {
      refreshId,
      status: finalStatus,
      failureStage: executionTrace.failureStage,
      failureReason: executionTrace.failureReason,
      enrichmentSource:
        effectiveSuccess && enrichmentUpdatedMeaningfulFields(allFieldsUpdated)
          ? preferCachedSnapshot
            ? "cache"
            : "apify"
          : null,
      at: completedAt,
      durationMs: executionTrace.durationMs,
    },
  };

  const { error: influencerUpdateError } = await supabase
    .from("influencers")
    .update({
      enrichment_status:
        finalStatus === "skipped"
          ? "never"
          : finalStatus,
      enrichment_source: effectiveSuccess && enrichmentUpdatedMeaningfulFields(allFieldsUpdated)
        ? "apify"
        : null,
      enrichment_priority: payload.priority,
      last_enriched_at:
        effectiveSuccess && enrichmentUpdatedMeaningfulFields(allFieldsUpdated)
          ? completedAt
          : creatorRow.last_enriched_at,
      next_refresh_at: computeNextRefreshAt({ followers: topFollowers }).toISOString(),
      apify_run_id: lastApifyRunId,
      profile_data_version: (creatorRow.profile_data_version ?? 0) + 1,
      metadata: nextMetadata,
      ...(influencerCategoriesChanged
        ? { categories: rollupInfluencerCategories }
        : {}),
      ...(countryWrite ? countryWritePayload(countryWrite) : {}),
      updated_at: completedAt,
    } as never)
    .eq("id", payload.influencerId);

  if (influencerUpdateError) {
    errors.push(`influencer: ${influencerUpdateError.message}`);
  }

  if (influencerCategoriesChanged) {
    allFieldsUpdated.push("influencer.categories");
  }
  if (countryWrite) {
    allFieldsUpdated.push("influencer.country_code");
  }

  if (effectiveSuccess) {
    await persistCreatorPrimaryIdentity(supabase, payload.influencerId);
  }

  await writeEnrichmentRun(supabase, {
    influencerId: payload.influencerId,
    discoveredProfileId: payload.discoveredProfileId,
    trigger: payload.trigger,
    priority: payload.priority,
    status:
      finalStatus === "enriched"
        ? "completed"
        : finalStatus === "partial" || finalStatus === "awaiting_profile_details"
          ? "partial"
          : "failed",
    source:
      effectiveSuccess && enrichmentUpdatedMeaningfulFields(allFieldsUpdated)
        ? preferCachedSnapshot
          ? "cache"
          : "apify"
        : null,
    apifyRunId: lastApifyRunId,
    forced: Boolean(payload.force),
    fieldsUpdated: allFieldsUpdated,
    attempt,
    errorMessage: errors.length > 0 ? errors.join("; ") : null,
    jobId: options?.jobId ?? null,
    requestedBy: payload.requestedBy,
    startedAt,
    completedAt,
    refreshId,
    failureStage: executionTrace.failureStage,
    executionTrace,
  });

  if (!anyApifyAvailable && !anySuccess) {
    if (!preferCachedSnapshot) {
      return {
        ok: false,
        status: "failed",
        message:
          errors.length > 0
            ? errors.join("; ")
            : "Apify acquisition blocked; no enrichment performed.",
        fieldsUpdated: allFieldsUpdated,
      };
    }
    if (hasBaselinePreview) {
      return {
        ok: true,
        status: "partial",
        message:
          errors.length > 0
            ? `Apify unavailable; kept profile preview. ${errors.join("; ")}`
            : "Apify unavailable; kept profile preview data.",
        fieldsUpdated: allFieldsUpdated,
      };
    }
    return {
      ok: false,
      status: "failed",
      message:
        errors.length > 0
          ? errors.join("; ")
          : "Apify is not configured; no enrichment performed.",
      fieldsUpdated: [],
    };
  }

  if (finalStatus === "partial" && !anySuccess && hasBaselinePreview) {
    return {
      ok: true,
      status: "partial",
      message:
        errors.length > 0
          ? `Full Apify enrichment failed; kept profile preview. ${errors.join("; ")}`
          : "Full Apify enrichment failed; kept profile preview data.",
      fieldsUpdated: allFieldsUpdated,
      apifyRunId: lastApifyRunId,
    };
  }

  if (finalStatus === "failed") {
    // Apify may already have been billed — do not throw (BullMQ would retry up to 3×).
    return {
      ok: false,
      status: "failed",
      message:
        errors.length > 0
          ? errors.join("; ")
          : "Enrichment failed for all platform accounts.",
      fieldsUpdated: allFieldsUpdated,
      apifyRunId: lastApifyRunId,
    };
  }

  return {
    ok: true,
    status: finalStatus,
    message:
      allFieldsUpdated.length > 0
        ? `Enriched ${allFieldsUpdated.length} field(s).`
        : "No changes (existing data current or manually protected).",
    fieldsUpdated: allFieldsUpdated,
    apifyRunId: lastApifyRunId,
  };
}
