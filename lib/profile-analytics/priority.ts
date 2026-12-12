import { metricWithConfidence } from "@/lib/creators/confidence";
import { normalizeCreatorCategoryChoices } from "@/lib/creators/category-choices";
import { normalizeCountryCode } from "@/lib/creators/creator-display-utils";
import { resolveCountryCode } from "@/lib/creators/country-code";
import { hasUgcCategory } from "@/lib/creators/ugc-category";
import { creatorHasPrCategory, CREATOR_PR_CATEGORY } from "@/lib/creators/category-keywords";
import type { UnifiedCreatorPlatform, UnifiedCreatorResult } from "@/lib/creators/types";
import { object, username } from "./normalize";
import { percentagePoints, readPercentUnit } from "@/features/profile-analytics/percent";
import { isProtectedAnalyticsField, newerApifyRefresh, type ApifyRefresh, type ApifyRefreshAccount } from "./apify-refresh";

const comparable = [
  ["follower_count", "follower_count", "followers", "followers"],
  ["engagement_rate", "engagement_rate", "engagement_rate", "engagementRate"],
  ["avg_likes", "average_likes", "avg_likes", "avgLikes"],
  ["avg_comments", "average_comments", "avg_comments", "avgComments"],
  ["avg_views", "average_views", "avg_views", "avgViews"],
] as const;

type MetricColumn = typeof comparable[number][0];

export type StoredCreatorMetricAccount = ApifyRefreshAccount & Partial<Record<MetricColumn, number | null>> & {
  id: string;
  influencer_id: string | null;
  platform: string | null;
  handle: string | null;
  normalized_username: string | null;
  metrics_is_manual_override: boolean | null;
  metrics_source: string | null;
  sync_source: string | null;
  field_sources: unknown;
  avg_reels_plays: unknown;
};

export type SavedCreatorMetrics = {
  platform_account_id: string;
  identity_key: unknown;
  performance: unknown;
  classification?: unknown;
  location?: unknown;
  introduction?: unknown;
  biography?: unknown;
  verified?: unknown;
  hashtags?: unknown;
  mentions?: unknown;
  engagement_unit: unknown;
  engagement_unit_fallback: unknown;
  saved_at?: string | null;
};

const cleanFact = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text && !/^(?:unknown|undefined|null|n\/?a|not available|unspecified|—|-|other)$/i.test(text) ? text : undefined;
};

function labelsFrom(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return normalizeCreatorCategoryChoices(values.flatMap(item => {
    const label = cleanFact(item) ?? cleanFact(object(item).name ?? object(item).label ?? object(item).tag ?? object(item).username);
    return label ? [label] : [];
  }));
}

const validMetric = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

export function applySavedCreatorMetrics(
  creator: UnifiedCreatorResult,
  accounts: ReadonlyMap<string, StoredCreatorMetricAccount>,
  saved: ReadonlyMap<string, SavedCreatorMetrics>,
  apify?: ReadonlyMap<string, ApifyRefresh>,
): UnifiedCreatorResult {
  if (!creator.influencer_id) return creator;
  const defaultAccountId = creator.platforms.some(platform => platform.id === creator.default_metrics_platform_account_id)
    ? creator.default_metrics_platform_account_id : creator.platforms[0]?.id;
  let metrics = creator.metrics;
  let profileChanges: Partial<UnifiedCreatorResult> = {};
  let hasChanges = false;
  const platforms = creator.platforms.map(platform => {
    const account = accounts.get(platform.id);
    const snapshot = saved.get(platform.id);
    if (!account || !snapshot || account.influencer_id !== creator.influencer_id) return platform;
    const platformKey = account.platform?.trim().toLowerCase();
    const handle = username(account.normalized_username || account.handle || "");
    if (!platformKey || !handle || platform.platform.trim().toLowerCase() !== platformKey
      || username(platform.handle ?? "") !== handle || snapshot.identity_key !== platformKey + ":" + handle) return platform;

    const provider = object(snapshot.performance);
    const refresh = newerApifyRefresh(account, apify?.get(platform.id), snapshot.saved_at);
    const chosenMetrics: NonNullable<UnifiedCreatorPlatform["preferred_metrics"]> = {};
    const next = { ...platform };
    const classification = object(snapshot.classification);
    const location = object(snapshot.location);
    const country = cleanFact(location.country_code ?? location.country);
    const countryCode = country ? normalizeCountryCode(resolveCountryCode(country)) ?? undefined : undefined;
    const apifyCategories = labelsFrom(refresh?.categories);
    const phylloCategories = labelsFrom(classification.category);
    const category = creator.categories_manual || isProtectedAnalyticsField(account, "categories", false)
      ? [] : apifyCategories.length ? apifyCategories : phylloCategories;
    const facts: NonNullable<UnifiedCreatorPlatform["profile_analytics_facts"]> = {};
    if (category.length) facts.category = category;
    if (countryCode && !isProtectedAnalyticsField(account, "country_code", false)) facts.countryCode = countryCode;
    const city = cleanFact(location.city);
    if (city && !isProtectedAnalyticsField(account, "city", false)) facts.city = city;
    for (const [key, field] of [["ageGroup", "age_group"], ["gender", "gender"], ["language", "language"], ["accountType", "platform_account_type"]] as const) {
      const value = cleanFact(classification[field]);
      if (value && !isProtectedAnalyticsField(account, field, false)) facts[key] = value;
    }
    const bio = cleanFact(refresh?.bio) ?? cleanFact(snapshot.introduction) ?? cleanFact(snapshot.biography);
    if (bio && !isProtectedAnalyticsField(account, "profile_bio", false)) next.profile_bio = bio;
    const verified = typeof refresh?.verified === "boolean" ? refresh.verified : snapshot.verified;
    if (typeof verified === "boolean" && !isProtectedAnalyticsField(account, "is_verified", false)) next.is_verified = verified;
    for (const field of ["hashtags", "mentions"] as const) {
      if (isProtectedAnalyticsField(account, field, false)) continue;
      const current = labelsFrom(refresh?.[field]);
      const available = current.length ? current : labelsFrom(snapshot[field]);
      if (available.length) next[field] = available;
    }
    if (Object.keys(facts).length) next.profile_analytics_facts = facts;
    if (platform.id === defaultAccountId) {
      const existingCategories = creator.browse_category_tags ?? creator.categories;
      const labels = facts.category ? normalizeCreatorCategoryChoices([
        ...facts.category,
        ...(creatorHasPrCategory(existingCategories) ? [CREATOR_PR_CATEGORY] : []),
        ...(hasUgcCategory(existingCategories) ? ["UGC"] : []),
      ]) : null;
      profileChanges = {
        ...(next.profile_bio !== platform.profile_bio && { bio: next.profile_bio }),
        ...(next.is_verified !== platform.is_verified && { is_platform_verified: next.is_verified }),
        ...(labels && { categories: labels, browse_category_tags: labels }),
        ...(facts.countryCode && { country_code: facts.countryCode, country_codes: [facts.countryCode] }),
        ...(facts.city && { city: facts.city }),
      };
    }
    for (const [column, providerKey, metric, apifyKey] of comparable) {
      // YouTube's subscriber count represents the same audience-size column.
      const incoming = column === "follower_count" && platformKey === "youtube"
        ? provider.subscriber_count ?? provider.follower_count : provider[providerKey];
      const locked = isProtectedAnalyticsField(account, column);
      const refreshed = refresh?.[apifyKey];
      const fromApify = !locked && validMetric(refreshed);
      const candidate = locked ? account[column] : fromApify ? refreshed : incoming;
      if (!validMetric(candidate)) continue;
      const value = !locked && !fromApify && column === "engagement_rate"
        ? percentagePoints(candidate, readPercentUnit(snapshot.engagement_unit ?? snapshot.engagement_unit_fallback) ?? "percentage_points")
        : candidate;
      if (!validMetric(value)) continue;
      next[column] = value;
      chosenMetrics[column] = locked ? "protected" : fromApify ? "apify" : "phyllo";
      if (platform.id === defaultAccountId) {
        const previous = metrics[metric];
        metrics = { ...metrics, [metric]: metricWithConfidence(value, locked ? previous.confidence : "estimated") };
      }
    }

    const reelsLocked = isProtectedAnalyticsField(account, "avg_reels_plays") || isProtectedAnalyticsField(account, "avg_views");
    const apifyReels = !reelsLocked && validMetric(refresh?.avgReelsPlays);
    const reels = reelsLocked ? account.avg_reels_plays : apifyReels ? refresh?.avgReelsPlays : provider.average_reels_views;
    if (validMetric(reels)) {
      next.metadata = { ...next.metadata, avg_reels_plays: reels };
      chosenMetrics.avg_reels_plays = reelsLocked ? "protected" : apifyReels ? "apify" : "phyllo";
    }
    if (!Object.keys(chosenMetrics).length && !next.profile_analytics_facts && next.profile_bio === platform.profile_bio
      && next.is_verified === platform.is_verified && next.hashtags === platform.hashtags && next.mentions === platform.mentions) return platform;
    hasChanges = true;
    return { ...next, preferred_metrics: chosenMetrics };
  });
  return hasChanges ? { ...creator, ...profileChanges, platforms, metrics } : creator;
}
