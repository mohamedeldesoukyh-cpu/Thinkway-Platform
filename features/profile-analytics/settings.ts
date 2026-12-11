"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/permissions-server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role-client";
import { analyticsConfig, isUuid } from "@/lib/profile-analytics/config";

export async function updateProfileAnalyticsAllocation(form: FormData) {
  const auth = await requirePermission(await createSupabaseServerClient(), "profile_analytics.admin");
  if ("error" in auth) throw new Error("Unauthorized");
  const period = form.get("period");
  const allocation = Number(form.get("allocation"));
  if (!isUuid(period) || !Number.isInteger(allocation) || allocation < 1 || allocation > 500) {
    throw new Error("Invalid allocation");
  }
  const { error } = await createServiceRoleClient().from("profile_analytics_periods")
    .update({ allocation }).eq("id", period).eq("environment", analyticsConfig().environment)
    .lte("starts_at", new Date().toISOString()).gt("ends_at", new Date().toISOString());
  if (error) throw new Error("Could not update the allocation");
  revalidatePath("/settings/discovery-engine");
}
