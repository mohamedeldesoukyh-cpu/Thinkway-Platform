import assert from "node:assert/strict";
import { test } from "node:test";
import { assignmentServiceOptions } from "./assignment-service-options";
import { QUOTATION_POST_TYPES, postTypePlatformKey } from "@/lib/quotations/quotation-deliverable-types";
import { packagePlatformsToCommercialRows } from "@/lib/assignments/sync-package-deliverables";

test("every quotation service is selectable on its destination platform", () => {
  for (const type of QUOTATION_POST_TYPES) {
    const platform = postTypePlatformKey(type.value) ?? "instagram";
    assert.ok(assignmentServiceOptions(platform).some(option => option.value === type.value), type.value);
  }
  assert.ok(!assignmentServiceOptions("instagram").some(option => option.value === "mirrored_tt"));
  assert.ok(assignmentServiceOptions("tiktok").some(option => option.value === "mirrored_tt"));
});

test("legacy selections stay visible and service choices are unique", () => {
  const options = assignmentServiceOptions("instagram", ["legacy_custom", "mirrored_ig"]);
  assert.ok(options.some(option => option.value === "legacy_custom"));
  assert.equal(new Set(options.map(option => option.value)).size, options.length);
});

test("mirrored, boosting and usage rights survive conversion to saved assignment rows", () => {
  const types = ["mirrored_ig", "boosting", "usage_right", "visit", "event_attendance", "exclusivity"];
  const rows = packagePlatformsToCommercialRows([{
    platform: "instagram", account_id: "account", handle: "creator", profile_url: null,
    follower_count: null, engagement_rate: null, audience_country: null, deliverables: types,
  }], { totalRevenueBeforeVat: 6000, totalCostBeforeVat: 3000, dueDate: null });
  assert.deepEqual(rows.map(row => row.deliverable_type), types);
  assert.equal(rows.reduce((sum, row) => sum + row.revenue_before_vat, 0), 6000);
});
