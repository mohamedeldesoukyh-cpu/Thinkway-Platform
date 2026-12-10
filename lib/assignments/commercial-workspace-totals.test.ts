import assert from "node:assert/strict";
import test from "node:test";
import { commercialWorkspaceLineTotals, commercialWorkspaceTotals } from "./commercial-workspace-totals";

const row = { revenue_before_vat: 50000, cost_before_vat: 25000, agency_fee_percent: 15, usage_rights_amount: 0, usage_rights_cost: 0 };
test("client total includes agency fees and exposes margin versus markup", () => {
  const total = commercialWorkspaceLineTotals(row);
  assert.equal(total.af, 7500); assert.equal(total.billable, 57500);
  assert.equal(total.gp, 32500); assert.equal(total.gpPct, 56.52); assert.equal(total.markupPct, 130);
});
test("usage-rights costs and fees reconcile selection totals with profit", () => {
  const rows = [row, { ...row, revenue_before_vat: 30000, cost_before_vat: 20000, usage_rights_amount: 1000, usage_rights_cost: 500 }];
  const total = commercialWorkspaceTotals(rows);
  assert.equal(total.af, 12150); assert.equal(total.billable, 93150); assert.equal(total.cost, 45500);
  assert.equal(total.gp, total.billable - total.cost);
  assert.equal(total.gpPct, total.gp / total.billable * 100);
  assert.deepEqual(commercialWorkspaceTotals([rows[0]]).billable, 57500);
});
test("free and zero-cost lines keep finite margins and undefined markup explicit", () => {
  assert.equal(commercialWorkspaceLineTotals({ ...row, revenue_before_vat: 0 }).gp, -25000);
  assert.equal(commercialWorkspaceLineTotals({ ...row, cost_before_vat: 0 }).markupPct, null);
  assert.equal(commercialWorkspaceTotals([]).gpPct, 0);
  assert.equal(commercialWorkspaceTotals([]).markupPct, null);
});
test("price corrections retain cents instead of rounding display totals to integers", () => {
  const total = commercialWorkspaceLineTotals({ ...row, revenue_before_vat: 30434.7826 });
  assert.equal(total.revenue, 30434.78); assert.equal(total.af, 4565.22); assert.equal(total.billable, 35000);
});
