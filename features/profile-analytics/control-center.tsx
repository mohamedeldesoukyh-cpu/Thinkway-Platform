import { requirePermission } from "@/lib/auth/permissions-server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { tryCreateServiceRoleClient } from "@/lib/supabase/service-role-client";
import { analyticsConfig } from "@/lib/profile-analytics/config";
import { updateProfileAnalyticsAllocation } from "./settings";

const IN_PROGRESS = new Set(["reserved", "dispatching", "received"]);
export async function ProfileAnalyticsControlCenter() {
  const auth = await requirePermission(await createSupabaseServerClient(), "profile_analytics.admin");
  if ("error" in auth) return null;
  const config = analyticsConfig();
  const { client } = tryCreateServiceRoleClient();
  const now = new Date();
  const result = await client?.from("profile_analytics_periods")
    .select("id,starts_at,ends_at,allocation,external_consumed,accepting_requests")
    .eq("environment", config.environment).order("starts_at", {ascending: false}).limit(12);
  const periods = result?.data ?? [];
  const current = periods.find(p => Date.parse(p.starts_at) <= now.getTime() && Date.parse(p.ends_at) > now.getTime());
  // Each scope has a maximum of 500 local requests per period.
  const requests = current ? await client?.from("profile_analytics_requests")
    .select("state,platform,actor_id,account_id").eq("period_id", current.id).neq("state", "cancelled") : undefined;
  const past = current ? await client?.from("profile_analytics_requests")
    .select("id,profile_analytics_periods!inner(environment)", {count: "exact", head: true})
    .neq("period_id", current.id).eq("profile_analytics_periods.environment", config.environment)
    .in("state", ["uncertain","dispatching"]) : undefined;
  const rows = requests?.data ?? [];
  const pending = rows.filter(row => IN_PROGRESS.has(row.state)).length;
  const uncertain = rows.filter(row => row.state === "uncertain").length + (past?.count ?? 0);
  const successful = rows.filter(row => row.state === "published").length;
  const failed = rows.filter(row => ["invalid","failed"].includes(row.state)).length;
  const usage = current ? await client?.rpc("profile_analytics_used_units", { p_period: current.id }) : undefined;
  const capacityUsed = typeof usage?.data === "number" ? usage.data : 0;
  const percent = current && capacityUsed * 100 / current.allocation;
  const alert = [100,90,75,50].find(level => percent != null && percent >= level);
  const counts = new Map<string, number>();
  rows.forEach(row => counts.set(row.platform, (counts.get(row.platform) ?? 0) + 1));
  return <section className="mt-6 space-y-4 rounded-lg border p-5" aria-labelledby="phyllo-settings">
    <h2 id="phyllo-settings" className="text-lg font-semibold">Phyllo Profile Analytics</h2>
    <p>{config.environment === "production" ? "Production" : "Staging"} · {config.clientId && config.secret ? "Credentials configured" : "Credentials missing"} · {config.enabled && current?.accepting_requests ? "Generation enabled" : "Generation disabled"}</p>
    <p>Subscription · $250/month December 2026–February 2027 · $350/month from March 2027 · quarterly invoicing</p>
    {result?.error || requests?.error || past?.error || usage?.error || (current && typeof usage?.data !== "number") ? <p role="status">Usage is temporarily unavailable.</p> : current ? <>
      <p>Period · {current.starts_at} to {current.ends_at}</p>
      <p>Allocation {current.allocation} · Remaining {Math.max(0, current.allocation - capacityUsed)} · Reserved or processing {pending} · Uncertain {uncertain}</p>
      <p>Published {successful} · Failed or invalid {failed} · Reconciled external usage {current.external_consumed}</p>
      {alert && <p role="status">Usage has reached {alert}% of the configured allocation.</p>}
      {counts.size > 0 && <p>{[...counts].map(([platform,count]) => platform + " " + count).join(" · ")}</p>}
      {rows.length > 0 && <details><summary>Usage by analyst and account</summary>
        <table className="w-full text-start text-sm"><thead><tr><th scope="col">Analyst ID</th><th scope="col">Account ID</th><th scope="col">Platform</th><th scope="col">Status</th></tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}><td>{row.actor_id}</td><td>{row.account_id ?? "Removed"}</td><td>{row.platform}</td><td>{row.state}</td></tr>)}</tbody></table>
      </details>}
      <form action={updateProfileAnalyticsAllocation} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="period" value={current.id} />
        <label htmlFor="phyllo-allocation">Monthly cap</label>
        <input className="w-24 rounded border bg-background p-1" id="phyllo-allocation" name="allocation" type="number" min="1" max="500" required defaultValue={current.allocation} />
        <button type="submit" className="rounded border px-3 py-1">Save cap</button>
      </form>
    </> : <p>No verified billing period has been configured. The maximum supported allocation is 500.</p>}
    {periods.length > 0 && <details><summary>Billing periods</summary><ul>{periods.map(period => <li key={period.id}>{period.starts_at.slice(0,10)} to {period.ends_at.slice(0,10)} · cap {period.allocation}</li>)}</ul></details>}
  </section>;
}
