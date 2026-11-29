import assert from "node:assert/strict";
import { test } from "node:test";
import { creatorFxAmount, makeCreatorFx } from "@/lib/commercial/creator-fx";
import { unitClientPriceFromDisplay } from "./quotation-unit-client-price";
import { withDeliverableCommercialPatch, computeDeliverableTotalClientCost } from "./quotation-deliverable-commercial";
import type { QuotationDeliverable } from "@/features/quotations/types";
import { computeQuotationDisplayTotals, computeQuotationRowComputed, type QuotationRowDraft } from "@/features/quotations/quotation-row-math";
import { rollupDeliverableCommercials } from "./quotation-deliverable-rollup";

const system = { from: "AED", to: "EGP", sourceRateToEgp: 14.88, targetRateToEgp: 1 };

test("54,000 EGP with 10% fee stays 59,400 after AED rollup and display conversion", () => {
  const override = makeCreatorFx("AED", "EGP", 15.5, 1);
  const revenue = unitClientPriceFromDisplay(54000, 1, { ...system, override });
  const rolled = rollupDeliverableCommercials([{ quantity: 1, cost: 20000, cost_currency: "AED", commercial_input_mode: "cost_revenue", revenue, af_pct: 10 } as QuotationDeliverable], { lineCurrency: "AED", fxRateToEgp: 14.88 });
  assert.ok(rolled);
  assert.equal(rolled.afPct, 10);
  const draft: QuotationRowDraft = { id: "rounding", mode: "cost_revenue", cost: 20000, revenue: rolled.revenue, costCurrency: "AED", fxRateToEgp: 14.88, gpPct: 0, gpValue: 0, afPct: rolled.afPct, revenueFxOverride: override };
  const totals = computeQuotationDisplayTotals([draft], "EGP", 1);
  assert.equal(totals.revenue, 54000);
  assert.equal(totals.af, 5400);
  assert.equal(totals.clientCost, 59400);
  assert.equal(totals.margin, -238200);
  assert.equal(computeQuotationRowComputed(draft).afValueEgp, 5400);
});

test("display entry preserves the entered price across repeats and adds agency fees once", () => {
  const revenue = unitClientPriceFromDisplay(554000, 3, system);
  assert.equal(creatorFxAmount(revenue / 3, system), 554000);
  const line = withDeliverableCommercialPatch({ quantity: 3, cost: 20000, cost_currency: "AED", commercial_input_mode: "cost_revenue", af_pct: 10 } as QuotationDeliverable, { revenue }, 14.88);
  // Existing agency-fee policy rounds the fee in the original currency before conversion.
  assert.equal(computeDeliverableTotalClientCost(line, 14.88) - revenue, 11169.36);
  assert.equal(creatorFxAmount(line.revenue! / 3, system), 554000);
  assert.equal(line.cost, 20000);
});

test("linked entry uses the revenue custom rate and preserves its precision", () => {
  const custom = { ...system, override: makeCreatorFx("AED", "EGP", 15.5, 1) };
  const original = unitClientPriceFromDisplay(554000.01, 1, custom);
  assert.equal(creatorFxAmount(original, custom), 554000.01);
  const draft: QuotationRowDraft = { id: "fixture", mode: "cost_revenue", cost: 20000, revenue: original, costCurrency: "AED", fxRateToEgp: 14.88, gpPct: 0, gpValue: 0, afPct: 0, revenueFxOverride: custom.override };
  const rolled = rollupDeliverableCommercials([{ quantity: 1, cost: 20000, cost_currency: "AED", commercial_input_mode: "cost_revenue", revenue: original, af_pct: 0 } as QuotationDeliverable], { lineCurrency: "AED", fxRateToEgp: 14.88 });
  assert.ok(rolled);
  draft.revenue = rolled.revenue;
  assert.equal(computeQuotationRowComputed(draft).revenueEgp, 554000.01);
  assert.equal(computeQuotationDisplayTotals([draft], "EGP", 1).revenue, 554000.01);
  assert.equal(unitClientPriceFromDisplay(310, 1, custom), 20);
  assert.equal(unitClientPriceFromDisplay(310, 1, { ...custom, override: null }), 310 / 14.88);
});

test("direct display rates, changed display currency and zero entry", () => {
  const usd = { ...system, to: "USD", targetRateToEgp: 50, directRates: { AED: 0.27 } };
  assert.equal(unitClientPriceFromDisplay(27, 2, usd), 200);
  assert.equal(unitClientPriceFromDisplay(0, 1, usd), 0);
  assert.equal(unitClientPriceFromDisplay(100, 2, { ...system, to: "AED" }), 200);
  assert.throws(() => unitClientPriceFromDisplay(10, 0, system));
  assert.throws(() => unitClientPriceFromDisplay(-10, 1, system));
  assert.throws(() => unitClientPriceFromDisplay(10, 1, { ...system, directRates: {} }));
});
