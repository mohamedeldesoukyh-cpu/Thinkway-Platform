import type { QuotationDeliverable } from "@/lib/domains/commercial/quotation-types";
import { computeAgencyFee, computeCommercials, type CommercialInputMode } from "@/lib/commercial/commercial-engine";

import {
  computeDeliverableClientPrice,
  deliverableQuantity,
  resolveDeliverableAfPct,
} from "@/lib/quotations/quotation-deliverable-commercial";

export type DeliverableCommercialRollup = {
  mode: CommercialInputMode;
  gpPctInput: number;
  gpValueInput: number;
  cost: number;
  /** Base client cost before agency fee. */
  revenue: number;
  afValue: number;
  /** Blended AF% across priced deliverables (afValue / revenue). */
  afPct: number;
  /** Base client cost + agency fee. */
  totalClientCost: number;
  gpValue: number;
  gpPct: number;
};

export type DeliverableRollupOptions = {
  lineCurrency: string;
  fxRateToEgp: number;
  /** Fallback AF% when a deliverable row has no `af_pct`. */
  lineAfPct?: number | null;
};

function fxRateForCurrency(currency: string, options: DeliverableRollupOptions): number {
  const normalized = (currency || options.lineCurrency || "EGP").toUpperCase();
  if (normalized === "EGP") return 1;
  return options.fxRateToEgp > 0 ? options.fxRateToEgp : 1;
}

function lineCurrencyRate(options: DeliverableRollupOptions): number {
  return fxRateForCurrency(options.lineCurrency, options);
}

/** Unit cost × pricing quantity for one deliverable row. */
export function deliverableLineCost(deliverable: QuotationDeliverable): number {
  const qty = deliverableQuantity(deliverable);
  const unitCost = Number(deliverable.cost ?? 0);
  return Number.isFinite(unitCost) && unitCost > 0 ? unitCost * qty : 0;
}

/** True when at least one deliverable has cost-detail pricing entered. */
export function hasPricedDeliverables(
  deliverables: QuotationDeliverable[] | null | undefined
): boolean {
  if (!deliverables?.length) return false;
  return deliverables.some((d) => {
    if (d.free_for_client === true) return true;
    if (deliverableLineCost(d) > 0) return true;
    const clientPrice = Number(d.revenue ?? 0);
    return Number.isFinite(clientPrice) && clientPrice > 0;
  });
}

/** Entry currency from the first priced deliverable row (Cost Detail selection). */
export function resolvePricedEntryCurrency(
  deliverables: QuotationDeliverable[] | null | undefined,
  fallback = "EGP"
): string {
  for (const deliverable of deliverables ?? []) {
    if (deliverable.free_for_client === true) {
      return (deliverable.cost_currency || fallback || "EGP").toUpperCase();
    }
    if (deliverableLineCost(deliverable) > 0) {
      return (deliverable.cost_currency || fallback || "EGP").toUpperCase();
    }
    const clientPrice = Number(deliverable.revenue ?? 0);
    if (Number.isFinite(clientPrice) && clientPrice > 0) {
      return (deliverable.cost_currency || fallback || "EGP").toUpperCase();
    }
  }
  return (fallback || "EGP").toUpperCase();
}

/** Sum deliverable cost, client price, and blended GP% in the quotation line currency. */
export function rollupDeliverableCommercials(
  deliverables: QuotationDeliverable[],
  options: DeliverableRollupOptions
): DeliverableCommercialRollup | null {
  if (!hasPricedDeliverables(deliverables)) return null;

  const targetRate = lineCurrencyRate(options);
  let costEgp = 0;
  let revenueEgp = 0;
  let afValueEgp = 0;

  for (const deliverable of deliverables) {
    const currency = (deliverable.cost_currency || options.lineCurrency || "EGP").toUpperCase();
    const rate = fxRateForCurrency(currency, options);
    const baseRevenue = computeDeliverableClientPrice(deliverable, rate);
    const afPct = resolveDeliverableAfPct(deliverable, options.lineAfPct);
    // Blend percentages before currency rounding so a 10% fee remains 10%.
    const afValue = baseRevenue * computeAgencyFee({ revenue: baseRevenue, afPct }).afPct / 100;
    costEgp += deliverableLineCost(deliverable) * rate;
    revenueEgp += baseRevenue * rate;
    afValueEgp += afValue * rate;
  }

  const cost = targetRate === 1 ? costEgp : costEgp / targetRate;
  const revenue = targetRate === 1 ? revenueEgp : revenueEgp / targetRate;
  const afValue = targetRate === 1 ? afValueEgp : afValueEgp / targetRate;
  const totalClientCost = revenue + afValue;
  const afPct = revenue > 0 ? Math.round(((afValue / revenue) * 100 + Number.EPSILON) * 10000) / 10000 : 0;
  const line = computeCommercials({ mode: "cost_revenue", cost, revenue });

  return {
    // A single package retains its explicitly selected pricing method.
    // Mixed packages need a fixed aggregate price at the parent-line level.
    mode: deliverables.length === 1 && !deliverables[0].free_for_client
      ? deliverables[0].commercial_input_mode ?? "cost_markup_pct" : "cost_revenue",
    gpPctInput: deliverables.length === 1 ? Number(deliverables[0].gp_pct) || 0 : line.gpPct,
    gpValueInput: line.gpValue,
    cost: line.cost,
    // Keep linked display-currency entry precise through the parent draft.
    revenue: deliverables.some(deliverable => deliverable.commercial_input_mode === "cost_revenue") ? revenue : line.revenue,
    afValue,
    afPct,
    totalClientCost,
    gpValue: line.gpValue,
    gpPct: line.gpPct,
  };
}

/** Sum deliverable cost and client price in EGP (for header totals). */
export function rollupDeliverableCommercialsEgp(
  deliverables: QuotationDeliverable[],
  options: DeliverableRollupOptions
): { costEgp: number; revenueEgp: number; gpValueEgp: number; gpPct: number } | null {
  const rolled = rollupDeliverableCommercials(deliverables, options);
  if (!rolled) return null;
  const rate = lineCurrencyRate(options);
  const costEgp = rolled.cost * rate;
  const revenueEgp = rolled.revenue * rate;
  return {
    costEgp,
    revenueEgp,
    gpValueEgp: revenueEgp - costEgp,
    gpPct: rolled.gpPct,
  };
}
