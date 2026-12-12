import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { requirePermission } from "@/lib/auth/permissions-server";
import type { UnifiedCreatorResult } from "@/lib/creators/types";
import { tryCreateServiceRoleClient } from "@/lib/supabase/service-role-client";
import { isUuid } from "./config";
import { applySavedCreatorMetrics, type SavedCreatorMetrics, type StoredCreatorMetricAccount } from "./priority";
import { apifyRefreshProjection, type ApifyRefresh } from "./apify-refresh";

const queryBatchSize = 100;

/** Selected metrics and public profile facts. This path leaves raw reports and commercial data in their existing stores. */
export async function withSavedCreatorMetrics(
  supabase: SupabaseClient,
  creators: UnifiedCreatorResult[],
): Promise<UnifiedCreatorResult[]> {
  const ids = [...new Set(creators.flatMap(creator => creator.influencer_id
    ? creator.platforms.map(platform => platform.id).filter(isUuid)
    : []))];
  if (!ids.length) return creators;
  const permission = await requirePermission(supabase, "profile_analytics.read");
  if ("error" in permission) return creators;
  const { client } = tryCreateServiceRoleClient();
  if (!client) return creators;

  const matches = new Map<string, StoredCreatorMetricAccount>();
  const saved = new Map<string, SavedCreatorMetrics>();
  const apify = new Map<string, ApifyRefresh>();
  for (let offset = 0; offset < ids.length; offset += queryBatchSize) {
    // Match the same user-visible account rows checked by analyticsAccess before using service-role reads.
    const accounts = await supabase.from("influencer_platform_accounts")
      .select("id,influencer_id,platform,handle,normalized_username,metrics_is_manual_override,metrics_source,sync_source,last_synced_at,apify_run_id,field_sources,follower_count,engagement_rate,avg_likes,avg_comments,avg_views,avg_reels_plays:metadata->avg_reels_plays")
      .in("id", ids.slice(offset, offset + queryBatchSize));
    if (accounts.error || !accounts.data?.length) continue;
    const visibleAccounts: StoredCreatorMetricAccount[] = accounts.data;
    const accountIds = visibleAccounts.map(account => account.id);
    const [result, refresh] = await Promise.all([
      client.from("creator_dna_accounts")
        .select("platform_account_id,identity_key:document->>identityKey,performance:document->fields->performance,classification:document->fields->classification,location:document->fields->identity->location,introduction:document->fields->identity->introduction,biography:document->fields->identity->biography,verified:document->fields->identity->is_verified,hashtags:document->fields->topics->top_hashtags,mentions:document->fields->topics->top_mentions,engagement_unit:document->extensions->profile->metric_units->engagement_rate,engagement_unit_fallback:document->extensions->profile->engagement_rate_unit,snapshot:ipl_snapshots!creator_dna_accounts_active_snapshot_id_fkey(fetched_at)")
        .in("platform_account_id", accountIds),
      client.from("ipl_snapshots").select(apifyRefreshProjection).eq("provider", "apify").eq("snapshot_type", "profile")
        .eq("is_latest", true).in("platform_account_id", accountIds).returns<ApifyRefresh[]>(),
    ]);
    if (result.error || !result.data?.length) continue;
    for (const account of visibleAccounts) matches.set(account.id, account);
    for (const row of result.data as unknown as Array<SavedCreatorMetrics & { snapshot: { fetched_at: string } | null }>) {
      saved.set(row.platform_account_id, { ...row, saved_at: row.snapshot?.fetched_at });
    }
    if (!refresh.error) for (const row of refresh.data ?? []) apify.set(row.platform_account_id, row);
  }
  if (!saved.size) return creators;
  return creators.map(creator => applySavedCreatorMetrics(creator, matches, saved, apify));
}
