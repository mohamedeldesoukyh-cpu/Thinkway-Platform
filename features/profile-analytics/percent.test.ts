import assert from "node:assert/strict";
import test from "node:test";
import { formatPercent, fullDistributionUnit, percentagePoints, readPercentUnit } from "./percent";

test("prints percentage points, fractional shares, true zero and rates above 100", () => {
  assert.equal(formatPercent(173.22), "173.22%");
  assert.equal(formatPercent(.573, "fraction"), "57.3%");
  assert.equal(formatPercent(.573), "0.57%");
  assert.equal(formatPercent(0), "0%");
  assert.equal(percentagePoints(.125, "fraction"), 12.5);
  assert.equal(readPercentUnit("score"), undefined);
});

test("recognizes a complete distribution without reinterpreting individual or partial values", () => {
  assert.equal(fullDistributionUnit([.573,.427,0]), "fraction");
  assert.equal(fullDistributionUnit([63.6,17,12,7.5]), "percentage_points");
  assert.equal(fullDistributionUnit([.019,.016,.008]), undefined);
  assert.equal(fullDistributionUnit([1]), undefined);
});
