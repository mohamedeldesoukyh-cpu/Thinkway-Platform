import assert from "node:assert/strict";
import test from "node:test";
import { buildReportDirectory, buildSavedViews } from "./catalogue";
import { EMPTY_FILTERS, areaCounts, catalogueSummary, filterReports, groupByArea, matchesView } from "./select";
import type { SavedCustomReport } from "@/lib/reports/custom/saved-custom-reports";

const reports = buildReportDirectory([], []);
test("directory retains actual routes, visibility, settings and favourite state", () => {
  const configured = buildReportDirectory([{ id: "pnl", name: "Monthly results", description: "Our results", currency: "USD", visibility: "all", shared_with: [] }], ["vr"], undefined, new Set(["pnl"]));
  assert.equal(configured.length, reports.length - 1);
  assert.equal(configured.some(r => r.id === "vr"), false);
  assert.deepEqual(configured.find(r => r.id === "pnl"), { id: "pnl", title: "Monthly results", summary: "Our results", href: "/reports/pnl?currency=USD", area: "finance", formats: ["html", "pdf", "excel"], favourite: true });
  assert.equal(reports.find(r => r.id === "client-profitability")?.href, "/reports/client-profitability");
  assert.equal(reports.find(r => r.id === "po-tracker")?.href, "/finance/po-tracker");
});
test("search combines query, area, favourites and permission filtering", () => {
  const list = reports.map(r => ({ ...r, favourite: r.id === "pnl", allowed: r.id !== "vr" }));
  assert.deepEqual(filterReports(list, { ...EMPTY_FILTERS, query: "p and l" }).map(r => r.id), ["pnl"]);
  assert.deepEqual(filterReports(list, { ...EMPTY_FILTERS, query: "p&l" }).map(r => r.id), ["pnl"]);
  assert.deepEqual(filterReports(list, { ...EMPTY_FILTERS, query: "poTracker" }).map(r => r.id), ["po-tracker"]);
  assert.equal(filterReports(list, { ...EMPTY_FILTERS, query: "vr", area: "finance" }).some(r => r.id === "vr"), false);
  assert.deepEqual(filterReports(list, { ...EMPTY_FILTERS, query: "excel", favouritesOnly: true }).map(r => r.id), ["pnl"]);
  assert.equal(filterReports(list, { ...EMPTY_FILTERS, query: "excel", area: "cash" }).length, 0);
  const counts = areaCounts(list, { ...EMPTY_FILTERS, favouritesOnly: true, area: "cash" });
  assert.equal(counts.all, 1); assert.equal(counts.finance, 1); assert.equal(counts.cash, 0);
});
test("grouped keyboard order and counts derive from available catalogue", () => {
  const grouped = groupByArea([...reports].reverse());
  assert.deepEqual(grouped.map(g => g.area), ["finance", "commercial", "cash", "talent", "planning"]);
  assert.equal(catalogueSummary(reports), "18 reports across finance, commercial, cash, talent and planning");
  assert.equal(catalogueSummary([]), "No reports available");
  assert.equal(catalogueSummary(reports.filter(r => r.id === "planning")), "1 report across planning");
});
test("saved views preserve columns, VAT, currency, filters and sharing without leaking hidden parents", () => {
  const saved: SavedCustomReport = { id: "00000000-0000-4000-8000-000000000001", name: "Q4 revenue", favorite: true, columns: ["revenue", "gp"], currency: "EGP", includeVat: true, visibility: "users", filters: { from: "2026-10-01", to: "2026-12-31" } };
  const [view] = buildSavedViews([saved], []);
  assert.equal(view.columns, 3); assert.equal(view.visibility, "shared"); assert.equal(view.favourite, true);
  const url = new URL(view.href, "https://example.test");
  assert.equal(url.pathname, "/reports/custom"); assert.equal(url.searchParams.get("from"), "2026-10-01");
  assert.equal(url.searchParams.get("savedReport"), saved.id); assert.equal(url.searchParams.get("includeVat"), "1");
  assert.equal(matchesView(view, "q4 revenue", reports), true); assert.equal(matchesView(view, "EGP", reports), true);
  assert.deepEqual(buildSavedViews([saved], ["custom"]), []);
});
