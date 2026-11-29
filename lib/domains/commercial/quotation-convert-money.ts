import { creatorFxAmount, creatorFxRate, readCreatorFx } from "@/lib/commercial/creator-fx";
import { computeAgencyFee } from "@/lib/commercial/commercial-engine";
import type { QuotationItemRow } from "./quotation-detail-types";

/** Same saved line amounts and separate cost/revenue FX rules as the quotation. */
export function quotationConvertMoney(item: QuotationItemRow, displayCurrency: string, displayRateToEgp: number, directRates?: Record<string, number>) {
  const currency = item.cost_currency || "EGP";
  const conversion = { from: currency, to: displayCurrency, sourceRateToEgp: item.fx_rate_to_egp, targetRateToEgp: displayRateToEgp, directRates };
  const revenueConversion = { ...conversion, override: item.revenue_fx_override };
  const costConversion = { ...conversion, override: item.cost_fx_override };
  const revenueDisplay = creatorFxAmount(item.revenue, revenueConversion);
  const agencyFeesDisplay = computeAgencyFee({ revenue: revenueDisplay, afPct: item.af_pct }).afValue;
  return {
    displayCurrency,
    revenueDisplay,
    costDisplay: creatorFxAmount(item.cost, costConversion),
    agencyFeesDisplay,
    totalDisplay: Math.round((revenueDisplay + agencyFeesDisplay + Number.EPSILON) * 100) / 100,
    revenueRate: creatorFxRate(revenueConversion),
    costRate: creatorFxRate(costConversion),
    revenueRateSource: readCreatorFx(item.revenue_fx_override)?.from === currency ? "Custom rate" : "System rate",
    costRateSource: readCreatorFx(item.cost_fx_override)?.from === currency ? "Custom rate" : "System rate",
  };
}
