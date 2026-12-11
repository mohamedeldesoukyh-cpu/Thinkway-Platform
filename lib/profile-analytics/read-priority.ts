import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { requirePermission } from "@/lib/auth/permissions-server";
import type { UnifiedCreatorResult } from "@/lib/creators/types";
import { tryCreateServiceRoleClient } from "@/lib/supabase/service-role-client";
import { isUuid } from "./config";
import { applySavedCreatorMetrics, type SavedCreatorMetrics, type StoredCreatorMetricAccount } from "./priority";

const queryBatchSize = 100;

/** Selected numeric evidence only. Raw responses and commercial fields never enter this read path. */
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
  for (let offset = 0; offset < ids.length; offset += queryBatchSize) {
    // Match the same user-visible account rows checked by analyticsAccess before using service-role reads.
    const accounts = await supabase.from("influencer_platform_accounts")
      .select("id,influencer_id,platform,handle,normalized_username,metrics_is_manual_override,metrics_source,sync_source,field_sources,follower_count,engagement_rate,avg_likes,avg_comments,avg_views,avg_reels_plays:metadata->avg_reels_plays")
      .in("id", ids.slice(offset, offset + queryBatchSize));
    if (accounts.error || !accounts.data?.length) continue;
    const visibleAccounts: StoredCreatorMetricAccount[] = accounts.data;
    const result = await client.from("creator_dna_accounts")
      .select("platform_account_id,identity_key:document->>identityKey,performance:document->fields->performance,engagement_unit:document->extensions->profile->metric_units->engagement_rate,engagement_unit_fallback:document->extensions->profile->engagement_rate_unit")
      .in("platform_account_id", visibleAccounts.map(account => account.id));
    if (result.error || !result.data?.length) continue;
    for (const account of visibleAccounts) matches.set(account.id, account);
    for (const row of result.data as SavedCreatorMetrics[]) saved.set(row.platform_account_id, row);
  }
  if (!saved.size) return creators;
  return creators.map(creator => applySavedCreatorMetrics(creator, matches, saved));
}
