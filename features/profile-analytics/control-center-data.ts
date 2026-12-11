import "server-only";

import { analyticsConfig } from "@/lib/profile-analytics/config";
import { tryCreateServiceRoleClient } from "@/lib/supabase/service-role-client";
import { summarizePhylloCredits, type BillingPeriod, type PhylloRequest } from "./control-center-metrics";

const heldStates = ["reserved", "dispatching", "received", "uncertain"] as const;

export async function loadPhylloControlCenter() {
  const config = analyticsConfig();
  const { client } = tryCreateServiceRoleClient();
  const timestamp = new Date().toISOString();
  const access = {
    generationConfigured: config.enabled,
    credentialsConfigured: Boolean(config.clientId && config.secret),
    workerEnabled: process.env.PHYLLO_WORKER_ENABLED === undefined ? null : process.env.PHYLLO_WORKER_ENABLED === "true",
    billingVerified: process.env.PHYLLO_BILLING_AND_RETENTION_VERIFIED === "true",
  };
  const unavailable = {
    ...access, generationEnabled: false, health: "unavailable" as const, period: null,
    credits: null, recent: null, periodHistory: [],
  };
  if (!client) return unavailable;

  const fields = "id,starts_at,ends_at,allocation,external_consumed,accepting_requests";
  const [active, history] = await Promise.all([
    client.from("profile_analytics_periods").select(fields).eq("environment", config.environment)
      .lte("starts_at", timestamp).gt("ends_at", timestamp).maybeSingle<BillingPeriod>(),
    client.from("profile_analytics_periods").select(fields).eq("environment", config.environment)
      .lte("ends_at", timestamp).order("starts_at", { ascending: false }).limit(6).returns<BillingPeriod[]>(),
  ]);

  const periodHistory = await Promise.all((history.data ?? []).map(async (period, index) => {
    const usage = index < 3 ? await client.rpc("profile_analytics_used_units", { p_period: period.id }) : null;
    return { ...period, used: typeof usage?.data === "number" ? usage.data : null };
  }));

  if (active.error) return { ...unavailable, periodHistory };
  const period = active.data;
  if (!period) return { ...unavailable, health: "unconfigured" as const, periodHistory };
  const threshold = new Date(Date.parse(period.starts_at) - 5 * 60_000).toISOString();
  const [usage, currentHolds, previousHolds, receivedHolds, recent] = await Promise.all([
    client.rpc("profile_analytics_used_units", { p_period: period.id }),
    client.from("profile_analytics_requests").select("id", { count: "exact", head: true })
      .eq("period_id", period.id).in("state", heldStates),
    client.from("profile_analytics_requests")
      .select("id,period:profile_analytics_periods!inner(environment,starts_at)", { count: "exact", head: true })
      .eq("period.environment", config.environment).lt("period.starts_at", period.starts_at)
      .in("state", ["dispatching", "uncertain"]),
    client.from("profile_analytics_requests")
      .select("id,period:profile_analytics_periods!inner(environment,starts_at),completed:ipl_provider_runs(completed_at)", { count: "exact", head: true })
      .eq("period.environment", config.environment).lt("period.starts_at", period.starts_at)
      .eq("state", "received").gte("completed.completed_at", period.starts_at)
      .or("dispatched_at.gte." + threshold + ",completed.not.is.null"),
    client.from("profile_analytics_requests")
      .select("id,state,platform,actor_id,account_id,created_at")
      .eq("period_id", period.id).neq("state", "cancelled")
      .order("created_at", { ascending: false }).limit(12).returns<PhylloRequest[]>(),
  ]);
  const holds = [currentHolds.count, previousHolds.count, receivedHolds.count];
  const held = holds.every((count): count is number => count !== null)
    ? holds.reduce<number>((sum, count) => sum + count, 0) : null;

  return {
    ...access, generationEnabled: config.enabled && period.accepting_requests, period, periodHistory,
    health: usage.error || typeof usage.data !== "number" ? "unavailable" as const : "ready" as const,
    credits: summarizePhylloCredits(period.allocation, typeof usage.data === "number" ? usage.data : null, held),
    recent: recent.error ? null : recent.data ?? [],
  };
}

export type PhylloControlCenterData = Awaited<ReturnType<typeof loadPhylloControlCenter>>;
