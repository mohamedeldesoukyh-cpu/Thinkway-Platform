import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { replacementPlatformSelections } from "./assignment-creator-replacement";
import { resolveCreatorPickerSearchInput } from "@/features/creators/picker/creator-picker-search-display";
import { parseProfileInputList } from "@/lib/social/parse-profile-url";
import type { InfluencerAssignmentProfile } from "./types";

const account = { id: "new-account", platform: "instagram", handle: "toffee.tiny", profile_url: "https://www.instagram.com/toffee.tiny/", follower_count: 25000, engagement_rate: 2, audience_country: "EG" };
const profile = { id: "new-creator", display_name: "Toffee", platforms: [account], suggested_currency: "USD", vat_registered: false, suggested_cost_vat_percent: 0 } as InfluencerAssignmentProfile;
const existing = [{ ...account, account_id: "old-account", handle: "thetinytoffee", selected: true, deliverables: ["instagram_reel"] }];

test("profile URLs with reels suffix resolve through the shared shortlist search and paste parsers", () => {
  const url = "https://www.instagram.com/toffee.tiny/reels/";
  const parsed = parseProfileInputList(url);
  assert.equal(parsed.parsed[0].normalized_username, "toffee.tiny");
  assert.equal(parsed.invalid.length, 0);
  assert.equal(resolveCreatorPickerSearchInput(url), "@toffee.tiny");
});

test("replacement starts a fresh scope using only the new creator's accounts", () => {
  const before = structuredClone(existing);
  const result = replacementPlatformSelections(profile);
  assert.deepEqual(result[0].deliverables, []);
  assert.equal(result[0].account_id, "new-account");
  assert.equal(result[0].handle, "toffee.tiny");
  assert.equal(result[0].selected, false);
  assert.deepEqual(existing, before);
});

test("replacement permits missing old platforms and multiple accounts for explicit selection", () => {
  assert.deepEqual(replacementPlatformSelections({ ...profile, platforms: [] }), []);
  const choices = replacementPlatformSelections({ ...profile, platforms: [account, { ...account, id: "second" }] });
  assert.deepEqual(choices.map(p => p.account_id), ["new-account", "second"]);
  assert.ok(choices.every(p => !p.selected && p.deliverables.length === 0));
});

test("per-deliverable submission does not recover the previous creator's stored scope", () => {
  const source = readFileSync(new URL("./components/campaign-line-sheet.tsx", import.meta.url), "utf8");
  const start = source.indexOf("  const effectiveCommercialRows = useMemo(");
  const end = source.indexOf("\n  const effectiveCommercialSummary", start);
  const code = ts.transpile(source.slice(start, end), { target: ts.ScriptTarget.ES2022 });
  const deps = { useMemo: (fn: () => unknown) => fn(), pricingMode: "per_deliverable", commercialRows: [], activeSelections: [],
    line: { influencer_id: "old", assignment: { platforms: existing } }, influencerId: "new", revenue: 55000, cost: 40000,
    usageRightsAmount: 0, usageRightsCost: 0, agencyFeePercent: 0, endDate: "" };
  const rows = new Function(...Object.keys(deps), `${code}; return effectiveCommercialRows;`)(...Object.values(deps));
  assert.deepEqual(rows, []);
});

// Execute the actual form loader with a fake network and setter boundary. No database writes.
function loaderHarness(options: { isEdit?: boolean; fail?: boolean } = {}) {
  const source = readFileSync(new URL("./components/campaign-line-sheet.tsx", import.meta.url), "utf8");
  const start = source.indexOf("  async function loadProfile(");
  const end = source.indexOf("\n  useEffect", start);
  const code = ts.transpile(source.slice(start, end), { target: ts.ScriptTarget.ES2022 });
  const values: Record<string, unknown> = { currency: "EGP", costVatPercent: 14, costVatExempt: false, cost: 40000, revenue: 55000, influencerId: "old-creator" };
  const setters = Object.fromEntries(["LoadingProfile", "Profile", "Selections", "CommercialRows", "Currency", "CostVatPercent", "CostVatExempt", "InfluencerId", "InfluencerLabel"].map(name => [`set${name}`, (value: unknown) => { values[name[0].toLowerCase() + name.slice(1)] = value; }]));
  const deps = { ...setters, otherService: false, profileRequest: { current: 0 }, isEdit: options.isEdit ?? true, currencyCode: "EGP", pricingMode: "per_deliverable", commercialRows: [{platform: "tiktok"}], replacementPlatformSelections,
    buildInitialSelections: () => existing, toast: { error: () => {} },
    fetch: async () => ({ json: async () => options.fail ? { error: "Unavailable" } : { profile } }) };
  const load = new Function(...Object.keys(deps), `${code}; return loadProfile;`)(...Object.values(deps)) as (id: string, previous?: typeof existing, replacement?: boolean) => Promise<boolean>;
  return { values, load };
}

test("changing creator retains current cost, revenue, currency and VAT despite new profile defaults", async () => {
  const { values, load } = loaderHarness();
  assert.equal(await load("new-creator", existing, true), true);
  assert.deepEqual([values.cost, values.revenue, values.currency, values.costVatPercent, values.costVatExempt], [40000, 55000, "EGP", 14, false]);
  assert.equal(values.influencerId, "new-creator");
  assert.deepEqual(values.commercialRows, []);
  assert.equal(values.loadingProfile, false);
});

test("opening an existing assignment does not replace its saved VAT or currency with profile defaults", async () => {
  const { values, load } = loaderHarness();
  await load("old-creator", existing);
  assert.equal(values.currency, "EGP");
  assert.equal(values.costVatPercent, 14);
});

test("a failed profile load leaves the selected creator and prices intact", async () => {
  const { values, load } = loaderHarness({ fail: true });
  assert.equal(await load("new-creator", existing, true), false);
  assert.equal(values.influencerId, "old-creator");
  assert.equal(values.cost, 40000);
  assert.equal(values.loadingProfile, false);
});

test("picker clears its busy state after a rejection or an unsuccessful selection", async () => {
  const source = readFileSync(new URL("../creators/picker/assignment-creator-picker.tsx", import.meta.url), "utf8");
  const start = source.indexOf("  function run(");
  const end = source.indexOf("\n  return <div", start);
  const code = ts.transpile(source.slice(start, end), { target: ts.ScriptTarget.ES2022 });
  const busy = { current: false };
  let pending = false;
  let error: unknown;
  const deps = { busy, setPending: (v: boolean) => { pending = v; }, setError: (v: unknown) => { error = v; }, toast: { error: () => {} } };
  const run = new Function(...Object.keys(deps), `${code}; return run;`)(...Object.values(deps)) as (work: () => Promise<void>) => void;
  run(async () => { throw new Error("Profile unavailable"); });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(pending, false);
  assert.equal(busy.current, false);
  assert.equal(error, "Profile unavailable");
  run(async () => {});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(pending, false);
  assert.equal(busy.current, false);
  assert.equal(error, null);
});
