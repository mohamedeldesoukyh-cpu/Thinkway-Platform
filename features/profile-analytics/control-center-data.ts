import "server-only";

import { analyticsConfig } from "@/lib/profile-analytics/config";
import { tryCreateServiceRoleClient } from "@/lib/supabase/service-role-client";
import { summarizePhylloCredits, type BillingPeriod, type PhylloRequest } from "./control-center-metrics";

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
  const [totals, recent] = await Promise.all([
    client.rpc("profile_analytics_credit_totals", { p_period: period.id }).maybeSingle<{ used: number; held: number }>(),
    client.from("profile_analytics_requests")
      .select("id,state,platform,actor_id,account_id,created_at")
      .eq("period_id", period.id).neq("state", "cancelled")
      .order("created_at", { ascending: false }).limit(12).returns<PhylloRequest[]>(),
  ]);

  return {
    ...access, generationEnabled: config.enabled && period.accepting_requests, period, periodHistory,
    health: totals.error || !totals.data ? "unavailable" as const : "ready" as const,
    credits: summarizePhylloCredits(period.allocation, totals.data?.used ?? null, totals.data?.held ?? null),
    recent: recent.error ? null : recent.data ?? [],
  };
}

export type PhylloControlCenterData = Awaited<ReturnType<typeof loadPhylloControlCenter>>;
