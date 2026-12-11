import { metricWithConfidence } from "@/lib/creators/confidence";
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
  engagement_unit: unknown;
  engagement_unit_fallback: unknown;
  saved_at?: string | null;
};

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
    if (!Object.keys(chosenMetrics).length) return platform;
    hasChanges = true;
    return { ...next, preferred_metrics: chosenMetrics };
  });
  return hasChanges ? { ...creator, platforms, metrics } : creator;
}
