import assert from "node:assert/strict";
import { test } from "node:test";
import { currentPackageDeliverables, currentDeliverablePosts } from "./current-commercial-allocation";

const rows = [1, 2, 3].map(id => ({ id: String(id), quantity: 1, revenue_before_vat: 10000,
  billable_amount: 11500, remaining_amount: 11500, invoiced_amount: 0, agency_fee_amount: 1500 }));
const sum = (rs: typeof rows, key: "billable_amount" | "revenue_before_vat") =>
  Math.round(rs.reduce((n, r) => n + r[key], 0) * 100) / 100;

test("package increases, decreases and zero replace old child amounts, with exact fee cents", () => {
  for (const revenue of [30434.78, 13043.47, 0, 50000]) {
    const result = currentPackageDeliverables({ pricing_mode: "package", revenue_before_vat: revenue, agency_fee_percent: 15 }, rows);
    assert.equal(sum(result, "revenue_before_vat"), revenue);
    assert.equal(sum(result, "billable_amount"), Math.round((revenue + Math.round(revenue * 15) / 100) * 100) / 100);
    result.forEach(r => assert.equal(r.remaining_amount, r.billable_amount));
    assert.deepEqual(currentPackageDeliverables({ pricing_mode: "package", revenue_before_vat: revenue, agency_fee_percent: 15 }, result), result);
  }
});
test("usage rights and explicit agency fee allocate without changing document identity", () => {
  const result = currentPackageDeliverables({ pricing_mode: "package", revenue_before_vat: 100, usage_rights_amount: 20, agency_fee_amount: 17.99 }, rows);
  assert.equal(sum(result, "billable_amount"), 137.99);
  assert.deepEqual(result.map(r => r.id), rows.map(r => r.id));
});
test("issued, paid and locked children remain unchanged", () => {
  for (const guard of [{ locked_at: "2026-01-01" }, { invoice_line_item_id: "invoice-item" }, { invoiced_amount: 1 }]) {
    const protectedRows = [{ ...rows[0], ...guard }, ...rows.slice(1)];
    assert.equal(currentPackageDeliverables({ pricing_mode: "package", revenue_before_vat: 1 }, protectedRows), protectedRows);
  }
});
test("per-deliverable prices remain authoritative", () => {
  assert.equal(currentPackageDeliverables({ pricing_mode: "per_deliverable", revenue_before_vat: 1 }, rows), rows);
});
test("posts reduce to current parent total, including zero and cent remainders", () => {
  for (const amount of [15000, 1, 0]) {
    const result = currentDeliverablePosts({ id: "parent", revenue_before_vat: amount, billable_amount: amount }, rows);
    assert.equal(sum(result, "billable_amount"), amount);
    assert.equal(sum(result, "revenue_before_vat"), amount);
    result.forEach(r => assert.equal(r.remaining_amount, r.billable_amount));
  }
});
test("post-level invoice locks preserve the entire parent allocation", () => {
  const protectedRows = [{ ...rows[0], invoice_line_item_id: "issued" }, ...rows.slice(1)];
  assert.equal(currentDeliverablePosts({ id: "parent", revenue_before_vat: 0 }, protectedRows), protectedRows);
});
