import "server-only";
import { requirePermission } from "@/lib/auth/permissions-server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role-client";
import { isUuid } from "./config";

export async function analyticsAccess(accountId: string, action: "read" | "generate" | "admin") {
  if (!isUuid(accountId)) return null;
  const supabase = await createSupabaseServerClient();
  const auth = await requirePermission(supabase, "profile_analytics." + action);
  if ("error" in auth) return null;
  const { data: account } = await supabase.from("influencer_platform_accounts")
    .select("id,influencer_id,platform,handle,normalized_username,profile_display_name,field_sources,metrics_is_manual_override,metrics_source,profile_data_version,sync_source,last_synced_at,apify_run_id,avatar_source,avatar_last_synced_at,profile_picture_url")
    .eq("id", accountId).maybeSingle();
  return account && { supabase, db: createServiceRoleClient(), account, auth };
}

export function analyticsReportLink(account: string, snapshot?: string) {
  return "/creators/profile-analytics/" + account + (snapshot ? "?snapshot=" + snapshot : "");
}
