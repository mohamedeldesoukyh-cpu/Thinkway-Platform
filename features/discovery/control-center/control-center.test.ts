import assert from "node:assert/strict";
import test from "node:test";
import { CONTROL_CENTER, CONTROL_TABS, controlCenterHref, resolveControlTab } from "@/lib/discovery/control-center/navigation";
import { summarizePhylloCredits } from "@/features/profile-analytics/control-center-metrics";
import { readDiscoveryApifyDailyUsage } from "@/lib/discovery/control-center/discovery-control-service";
import type { SupabaseClient } from "@supabase/supabase-js";

test("routes every tab and legacy bookmark, with denied tabs falling back to overview", () => {
  const all = CONTROL_TABS.map(tab => tab.id);
  for (const tab of all) {
    const url = new URL(controlCenterHref(tab), "http://local.test");
    assert.equal(url.pathname, CONTROL_CENTER);
    assert.equal(resolveControlTab(url.searchParams.get("tab"), all), tab);
  }
  assert.equal(controlCenterHref("phyllo", "phyllo-credits"), CONTROL_CENTER + "?tab=phyllo#phyllo-credits");
  assert.equal(resolveControlTab(null, all, "phyllo-settings"), "phyllo");
  assert.equal(resolveControlTab(null, all, "apify-settings"), "apify");
  assert.equal(resolveControlTab("dna", ["overview", "phyllo"]), "overview");
  assert.equal(resolveControlTab("phyllo", ["overview", "apify", "dna", "policies"]), "overview");
  assert.equal(resolveControlTab("invalid", all), "overview");
});

test("distinguishes missing Phyllo usage from confirmed zero and caps available credits", () => {
  assert.equal(summarizePhylloCredits(500, null, null), null);
  assert.deepEqual(summarizePhylloCredits(500, 0, 0), { used: 0, held: 0, consumed: 0, remaining: 500, percent: 0 });
  assert.deepEqual(summarizePhylloCredits(500, 220, 15), { used: 220, held: 15, consumed: 205, remaining: 280, percent: 44 });
  assert.deepEqual(summarizePhylloCredits(500, 550, null), { used: 550, held: null, consumed: null, remaining: 0, percent: 110 });
  assert.equal(summarizePhylloCredits(500, 15, 30)?.consumed, null);
});

test("Apify distinguishes zero recorded operations from a read error", async () => {
  function db(data: unknown, error?: unknown) {
    const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data, error }) };
    return { from: () => query } as unknown as SupabaseClient;
  }
  assert.equal(await readDiscoveryApifyDailyUsage(db(null, { code: "unavailable" }), "2026-12-11"), null);
  assert.deepEqual(await readDiscoveryApifyDailyUsage(db(null), "2026-12-11"),
    { usageDate: "2026-12-11", requestCount: 0, creditsUsed: 0 });
  assert.deepEqual(await readDiscoveryApifyDailyUsage(db({ usage_date: "2026-12-11", request_count: 18, credits_used: 5.2 }), "2026-12-11"),
    { usageDate: "2026-12-11", requestCount: 18, creditsUsed: 5.2 });
});
