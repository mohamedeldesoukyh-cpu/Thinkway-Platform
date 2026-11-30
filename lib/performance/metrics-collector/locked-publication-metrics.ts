import type { SupabaseClient } from "@supabase/supabase-js";

/** Keep in sync with publication_metrics_only_update in the database migration. */
export const LOCKED_PUBLICATION_METRIC_FIELDS = [
  "views", "unique_views", "reach", "reach_source", "actual_reach", "forecast_reach",
  "impressions", "impressions_source", "actual_impressions", "forecast_impressions",
  "likes", "comments", "shares", "saves", "engagements", "engagement_rate",
  "engagement_rate_method", "plays", "clicks", "watch_time_seconds",
  "average_watch_time_seconds", "completion_rate", "view_rate", "cpm", "cpv", "cpe", "cpc",
  "engagement_views", "engagement_likes", "engagement_comments", "engagement_shares",
  "metrics_refresh_status", "metrics_refresh_attempted_at", "metrics_next_refresh_at",
  "metrics_collection_source", "metrics_provider", "metrics_confidence", "last_synced_at",
  "sync_status", "sync_source", "api_sync_status", "detection_source", "updated_at",
] as const;

export function isPostedAccountingLock(error: { code?: string; message: string }): boolean {
  return (!error.code || error.code === "23514") && (
    error.message.includes("This assignment or shared campaign setting is locked by a posted Accounting document.") ||
    error.message.includes("Campaign is locked because a linked document is posted to Accounting.")
  );
}

/** Save counters independently of provider metadata that can change billing dates. */
export async function persistMetricsWithOptionalMetadata(
  supabase: SupabaseClient,
  input: { publicationId: string; campaignHeaderId: string; payload: Record<string, unknown> }
): Promise<void> {
  const metrics: Record<string, unknown> = {};
  const metadata: Record<string, unknown> = {};
  const allowed = new Set<string>(LOCKED_PUBLICATION_METRIC_FIELDS);
  for (const [key, value] of Object.entries(input.payload)) {
    if (key === "publication_date" || key === "thumbnail_url") metadata[key] = value;
    else if (allowed.has(key)) metrics[key] = value;
    else throw new Error(`Unexpected publication metrics field: ${key}`);
  }
  const update = (payload: Record<string, unknown>) => supabase.from("campaign_publications")
    .update(payload as never).eq("id", input.publicationId).eq("campaign_header_id", input.campaignHeaderId);
  const { error } = await update(metrics);
  if (error) throw new Error(error.message);
  if (Object.keys(metadata).length === 0) return;
  const { error: metadataError } = await update(metadata);
  if (metadataError && !isPostedAccountingLock(metadataError)) throw new Error(metadataError.message);
  if (metadataError) console.info("[metrics-collector] preserved Accounting-locked publication metadata", {
    publicationId: input.publicationId,
  });
}
