import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  aggregateCampaignDisplayFinancials,
  resolveLineCostAmount,
  resolveLineCostCurrency,
  resolveLineRevenueCurrency,
} from "./campaign-display-financials";

describe("campaign-display-financials", () => {
  it("reflects revised assignment revenue and fees in the campaign and Billing summary", () => {
    const amounts = [50000, 30434.78, 60000, 91304.35, 13043.47, 21739.13];
    const costs = [25000, 20000, 25000, 65000, 5000, 10000];
    const calculate = (revenues: number[]) => aggregateCampaignDisplayFinancials({
      displayCurrency: "EGP", rateToEgpByCurrency: new Map([["EGP", 1]]),
      lines: revenues.map((revenue_before_vat, i) => ({
        currency_code: "EGP", revenue_before_vat,
        agency_fee_percent: 15, cost_before_vat: costs[i],
      })),
    });
    const current = calculate(amounts);
    assert.equal(current.revenue, 306499.99);
    assert.equal(current.cost, 150000);
    assert.equal(current.gp, 156499.99);
    assert.equal(Math.round((current.gp - 26300) * 100) / 100, 130199.99);
    // Reductions must also refresh; old deliverable allocations cannot be a floor.
    const reduced = calculate(amounts.map((amount, i) => i === 4 ? 10000 : amount));
    assert.equal(reduced.revenue, 303000);
    assert.equal(calculate(amounts).revenue, current.revenue);
  });
  it("uses direct pairs for campaign costs, revenue and profit", () => {
    const result = aggregateCampaignDisplayFinancials({
      displayCurrency: "USD", rateToEgpByCurrency: new Map([["USD", 58], ["AED", 15.5]]),
      directRates: { USD: 1, AED: 0.27229408, EGP: 1 / 58 },
      lines: [{ currency_code: "AED", revenue_before_vat: 26200, cost_received: 18800, cost_received_currency: "AED" }],
    });
    assert.equal(result.revenue, 7134.10);
    assert.equal(result.cost, 5119.13);
    assert.equal(result.gp, 2014.97);
    assert.equal(result.revenue_egp, 406100);
  });
  it("reconciles client cost and agency fees with investment under negotiated FX", () => {
    const result = aggregateCampaignDisplayFinancials({
      displayCurrency: "USD", rateToEgpByCurrency: new Map([["USD", 60], ["AED", 20]]),
      lines: [{ currency_code: "AED", revenue_before_vat: 1000, usage_rights_amount: 100,
        agency_fee_percent: 10, cost_received: 500, cost_received_currency: "AED",
        revenue_fx_override: JSON.stringify({ from: "AED", to: "USD", rate: 0.3, targetRateToEgp: 50 }) }],
    });
    assert.equal(result.client_cost_before_agency_fees, 330);
    assert.equal(result.agency_fees, 33);
    assert.equal(result.revenue, 363);
    assert.equal(result.client_cost_before_agency_fees + result.agency_fees, result.revenue);
  });

  it("resolves entry currencies independently of display CCY", () => {
    assert.equal(
      resolveLineRevenueCurrency({ currency_code: "USD" }, "EGP"),
      "USD"
    );
    assert.equal(
      resolveLineCostCurrency(
        { currency_code: "EGP", cost_received_currency: "USD" },
        "EGP"
      ),
      "USD"
    );
    assert.equal(
      resolveLineCostAmount({ cost_received: 10000, cost_before_vat: 500000 }),
      10000
    );
  });

  it("projects USD line commercials into EGP display CCY", () => {
    const rateToEgpByCurrency = new Map([
      ["EGP", 1],
      ["USD", 50],
    ]);
    const result = aggregateCampaignDisplayFinancials({
      displayCurrency: "EGP",
      rateToEgpByCurrency,
      lines: [
        {
          currency_code: "USD",
          revenue_before_vat: 11200,
          cost_before_vat: 10000,
          cost_received: 10000,
          cost_received_currency: "USD",
          agency_fee_percent: 0,
          agency_fee_amount: 0,
        },
        {
          currency_code: "USD",
          revenue_before_vat: 5600,
          cost_before_vat: 5000,
          cost_received: 5000,
          cost_received_currency: "USD",
          agency_fee_percent: 0,
          agency_fee_amount: 0,
        },
      ],
    });

    assert.equal(result.currency_code, "EGP");
    assert.equal(result.revenue, 840_000); // (11200+5600)*50
    assert.equal(result.cost, 750_000); // (10000+5000)*50
    assert.equal(result.gp, 90_000);
    assert.equal(result.revenue_egp, 840_000);
    assert.equal(result.cost_egp, 750_000);
  });

  it("keeps USD display when invoice CCY is USD", () => {
    const rateToEgpByCurrency = new Map([
      ["EGP", 1],
      ["USD", 50],
    ]);
    const result = aggregateCampaignDisplayFinancials({
      displayCurrency: "USD",
      rateToEgpByCurrency,
      lines: [
        {
          currency_code: "USD",
          revenue_before_vat: 11200,
          cost_before_vat: 10000,
          cost_received: 10000,
          cost_received_currency: "USD",
        },
      ],
    });

    assert.equal(result.revenue, 11200);
    assert.equal(result.cost, 10000);
    assert.equal(result.gp, 1200);
  });

  it("matches the production campaign after the USD rate overwrite", () => {
    const result = aggregateCampaignDisplayFinancials({
      displayCurrency: "EGP", rateToEgpByCurrency: new Map([["USD", 52.2151]]),
      lines: [[11200,10000],[5600,5000],[916,817],[458,409],[274,245]].map(([revenue,cost]) => ({
        currency_code: "USD", revenue, cost_received: cost, cost_received_currency: "USD",
      })),
    });
    assert.equal(result.revenue, 963264.17);
    assert.equal(result.cost, 860034.92);
    assert.equal(result.gp, 103229.25);
  });

  it("converts every entry currency, including fees and usage rights", () => {
    const result = aggregateCampaignDisplayFinancials({
      displayCurrency: "EGP", rateToEgpByCurrency: new Map([["USD",60],["AED",16],["EUR",65],["GBP",75],["SAR",16]]),
      lines: ["USD","AED","EUR","GBP","SAR"].map(currency_code => ({
        currency_code, revenue: 100, cost_received: 50, cost_received_currency: currency_code,
        usage_rights_amount: 10, usage_rights_cost: 5, agency_fee_percent: 10,
      })),
    });
    assert.equal(result.revenue, 121 * 232);
    assert.equal(result.cost, 50 * 232);
    assert.equal(result.gp, 66 * 232);
  });

  it("does not silently treat missing foreign rates as EGP", () => {
    assert.throws(() => aggregateCampaignDisplayFinancials({
      displayCurrency: "EGP", rateToEgpByCurrency: new Map(),
      lines: [{currency_code: "USD", revenue: 100}],
    }), /Missing FX rate: USD/);
  });
});
