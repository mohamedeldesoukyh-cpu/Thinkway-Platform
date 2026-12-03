/**
 * Pure quotation/commercial line engine (no DB). Normalizes a raw commercial
 * input (mode + cost/currency + one of gp%/revenue/gp value) into the canonical
 * persisted shape: original-currency commercials PLUS EGP-converted values,
 * given a pre-resolved FX rate. Used by both shortlist Commercial tab and
 * quotation items so the math is identical everywhere. Unit-tested.
 */
import type {
  CommercialInput,
  CommercialInputMode,
  CommercialTotals,
  NormalizeLineInput,
  NormalizedCommercialLine,
} from "@/lib/domains/commercial/types";
import {
  computeAgencyFee,
  computeCommercials,
} from "@/lib/commercial/commercial-engine";
import {
  aggregateEgpTotals,
  REPORTING_CURRENCY,
  toEgp,
} from "@/lib/commercial/fx-aggregation";

export type {
  NormalizeLineInput,
  NormalizedCommercialLine,
} from "@/lib/domains/commercial/types";

export function normalizeCommercialLine(
  input: NormalizeLineInput,
  options?: { preserveRevenuePrecision?: boolean },
): NormalizedCommercialLine {
  const currency = (input.costCurrency || REPORTING_CURRENCY).toUpperCase();
  const isEgp = currency === REPORTING_CURRENCY;
  // EGP lines always use rate 1; otherwise use the resolved rate (>0).
  const rate = isEgp ? 1 : input.fxRateToEgp > 0 ? input.fxRateToEgp : 1;

  const commercial: CommercialInput = {
    mode: input.mode,
    cost: input.cost,
    gpPct: input.gpPct,
    revenue: input.revenue,
    gpValue: input.gpValue,
  };
  const r = computeCommercials(commercial);
  // Persist the percentage in the same basis as the selected input mode.
  // computeCommercials returns margin on revenue, even for markup input;
  // saving that margin as markup makes the price shrink on every reload/save.
  const markupPct = Number(input.gpPct);
  const persistedPct = input.mode === "cost_markup_pct"
    ? Number.isFinite(markupPct) ? Math.round((markupPct + Number.EPSILON) * 10000) / 10000 : 0
    : r.gpPct;
  // A display-currency price can have fractional native cents. Round only
  // after FX conversion; the quotation database retains this native precision.
  if (options?.preserveRevenuePrecision && input.mode === "cost_revenue" && r.valid && Number.isFinite(input.revenue)) {
    r.revenue = Number(input.revenue);
  }
  const af = computeAgencyFee({
    revenue: r.revenue,
    afPct: input.afPct,
    gpValue: r.gpValue,
  });

  return {
    commercial_input_mode: input.mode,
    cost: r.cost,
    cost_currency: currency,
    revenue: r.revenue,
    gp_pct: persistedPct,
    gp_value: r.gpValue,
    af_pct: af.afPct,
    af_value: af.afValue,
    fx_rate_to_egp: rate,
    cost_egp: toEgp(r.cost, rate),
    revenue_egp: toEgp(r.revenue, rate),
    gp_value_egp: toEgp(r.gpValue, rate),
    af_value_egp: toEgp(af.afValue, rate),
    valid: r.valid,
    warning: r.warning,
  };
}

/** Aggregate normalized lines into quotation header totals (EGP). */
export function computeQuotationTotals(
  lines: Pick<
    NormalizedCommercialLine,
    "cost_egp" | "revenue_egp" | "gp_value_egp" | "af_value_egp"
  >[]
): CommercialTotals {
  return aggregateEgpTotals(
    lines.map((l) => ({
      costEgp: l.cost_egp,
      revenueEgp: l.revenue_egp,
      gpValueEgp: l.gp_value_egp,
      afValueEgp: l.af_value_egp,
    }))
  );
}
