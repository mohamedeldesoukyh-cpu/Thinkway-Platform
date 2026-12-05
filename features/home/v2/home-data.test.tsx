import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { HomeDashboardSnapshot, FinanceAlert, VatLedger } from "./types";
import { actualCost, buildQueue, filterQueue, selectFocus } from "./home-data";
import { FinancialSnapshot } from "./components/FinancialSnapshot";
import { RecentCampaigns } from "./components/RecentCampaigns";
import { OperationsSummary } from "./components/OperationsSummary";
import { VatSummary } from "./components/VatSummary";

const snapshot = (alerts: FinanceAlert[] = []): HomeDashboardSnapshot => ({
  alerts: { alerts, by_group: Object.fromEntries(
    ["collections", "billing", "vendor", "po", "profitability"].map(group =>
      [group, alerts.filter(a => a.group === group)]),
  ) as HomeDashboardSnapshot["alerts"]["by_group"] },
  unbilled: 25, overdue: { amount: 200, count: 2 }, missing_po: 1,
  greetingName: "Test", displayName: "Test", userHandle: "test", userInitials: "T",
  active_campaigns: 1, total_revenue: 1000, gross_profit: -100, active_vendors: 1,
  currency_code: "EGP", margin_percent: -10, outstanding_revenue: 500,
  assignments_count: 2, pipeline_revenue: 300, pipeline_campaigns: 1,
  po_total: 100, po_consumed: 125, po_consumed_percent: 125,
  recent_campaigns: [], top_vendors: [], billing_alert: null,
});

test("preserves focus priority without claiming other alerts are clear", () => {
  const s = snapshot([{ id: "po", group: "po", severity: "danger", title: "PO exceeded", description: "Over limit", href: "/finance/po-tracker" }]);
  assert.equal(selectFocus(s).reason, "unbilled");
  s.unbilled = 0;
  assert.equal(selectFocus(s).action?.href, "/collections?tab=overdue");
  s.overdue.count = 0;
  assert.equal(selectFocus(s).action?.href, "/collections");
  s.outstanding_revenue = 0;
  assert.doesNotMatch(selectFocus(s).headline, /is clear/);
});

test("does not combine PO headroom with excess and retains every alert destination", () => {
  const alerts: FinanceAlert[] = [
    { id: "near", group: "po", severity: "warning", title: "Near limit", description: "Remaining headroom", amount: 20, href: "/finance/po-tracker" },
    { id: "over", group: "po", severity: "danger", title: "Exceeded", description: "Over budget", amount: 30, href: "/campaigns/a" },
  ];
  const queue = buildQueue(snapshot(alerts));
  assert.equal(queue[0].total, null);
  assert.equal(queue[0].severity, "danger");
  assert.deepEqual(queue[0].items.map(a => a.href), alerts.map(a => a.href));
  assert.equal(filterQueue(queue, "billing").length, 0);
});

test("keeps invoice balances, overdue subsets and negative margins distinct", () => {
  const s = snapshot();
  const before = structuredClone(s);
  const html = renderToStaticMarkup(<FinancialSnapshot snapshot={s} />);
  assert.equal(actualCost(s), 1100);
  assert.match(html, /500\.00/);
  assert.match(html, /EGP 200\.00/);
  assert.doesNotMatch(html, /700\.00/);
  assert.match(html, /-10\.0%/);
  assert.match(html, /including VAT/);
  assert.match(html, /Recognized revenue = Actual \+ ACC/);
  assert.deepEqual(s, before);
});

test("campaign rows preserve native currencies and PO over-limit stays explicit", () => {
  const s = snapshot();
  s.recent_campaigns = [{ id: "a", name: "Campaign", document_number: "CAMP-2026-0001", status: "active", status_label: "Active", revenue: 123, currency_code: "USD", margin_percent: 12, client_initials: "C" }];
  const rows = renderToStaticMarkup(<RecentCampaigns snapshot={s} />);
  assert.match(rows, /USD 123\.00/);
  assert.doesNotMatch(rows, /EGP 123/);
  assert.match(rows, /href="\/campaigns\/a"/);
  const operations = renderToStaticMarkup(<OperationsSummary snapshot={s} />);
  assert.match(operations, /125%/);
  assert.match(operations, /EGP 25\.00/);
  assert.match(operations, /inline-size:100%/);
});

test("home separates recognized Actual and ACC from unfinished BIH with matching costs", () => {
  const s = snapshot();
  s.media_buckets = {actual:{revenue:400,cost:200},accrued:{revenue:600,cost:900},bih:{revenue:800,cost:500}};
  const html = renderToStaticMarkup(<FinancialSnapshot snapshot={s} />);
  assert.match(html, /Actual · completed and invoiced/);
  assert.match(html, /ACC · completed, not invoiced/);
  assert.match(html, /BIH · not yet completed\/went live/);
  assert.match(html, /EGP 800.00/);
  assert.match(html, /EGP -300.00/);
  assert.doesNotMatch(html, /Not yet live \(Acc.\)/);
});

test("VAT uses authoritative carry-forward per country and currency, and isolates failure", () => {
  const data: VatLedger = { entries: [], payments: [], provisional: [] };
  for (const [id, country, currency, vatIn] of [["1", "EG", "EGP", 100], ["2", "AE", "AED", 250]] as const) {
    data.entries.push({ id, country, currency, vatIn, vatOut: 0, date: "2026-10-01", name: "Test", invoice: id, source: "Client invoice" });
  }
  const html = renderToStaticMarkup(<VatSummary data={data} status="ok" />);
  assert.match(html, /EGP/); assert.match(html, /AED/);
  assert.match(html, /100\.00/); assert.match(html, /250\.00/);
  assert.doesNotMatch(html, /350\.00/);
  assert.match(html, /country=AE/);
  const failure = renderToStaticMarkup(<VatSummary data={null} status="error" />);
  assert.doesNotMatch(failure, /No confirmed VAT records/);
  assert.match(failure, /could not be loaded/i);
});

test('BIH has a dedicated card and after-RS profit does not inflate displayed creator cost',()=>{
 const s=snapshot();
 s.recognized_cost=600;s.revenue_share=100;s.gross_profit=300;s.margin_percent=30;
 s.media_buckets={actual:{revenue:400,cost:200,gp:160},accrued:{revenue:600,cost:400,gp:140},bih:{revenue:1000,cost:700,gp:200}};
 const cards=renderToStaticMarkup(<FinancialSnapshot snapshot={s} part="balances"/>);
 assert.match(cards,/aria-labelledby="thw-bal-bih"/);assert.match(cards,/BIH · Budget in hand/);
 assert.match(cards,/EGP 1,000\.00/);assert.match(cards,/EGP 700\.00/);assert.match(cards,/GP after RS/);assert.match(cards,/EGP 200\.00/);
 const strip=renderToStaticMarkup(<FinancialSnapshot snapshot={s} part="strip"/>);
 assert.equal(actualCost(s),600);assert.match(strip,/Recognized GP · after RS/);assert.match(strip,/30\.0%/);assert.doesNotMatch(strip,/before revenue share/);
});
