import { buildRecognitionEvents, type RecognitionEvent } from "./reporting-financials";
import { creatorFxAmount } from "@/lib/commercial/creator-fx";
import { requireReportingRate, resolveLineRevenueCurrency } from "@/lib/campaigns/campaign-display-financials";
import { isActiveInvoiceForFinancialTotals } from "@/lib/finance/status/invoice-status";
import { roundMoney } from "@/lib/analytics/aggregations/round";

export type MediaInvoice = { id: string; campaign_header_id: string | null; currency: string; status: string; regeneration_status?: string | null; issue_date: string | null };
export type MediaInvoiceItem = { id: string; invoice_id: string; campaign_line_id: string | null; assignment_deliverable_id?: string | null; assignment_post_schedule_id?: string | null; revenue_before_vat?: number | null; line_total?: number | null };
export type MediaBucketInput = Parameters<typeof buildRecognitionEvents>[0] & {
  invoices?: MediaInvoice[]; invoiceItems?: MediaInvoiceItem[];
  /** Reuse coverage when presenting original currencies instead of converted EGP. */
  invoiceCoverage?: ReadonlyMap<string, number>;
};
export type MediaBucketEvent = RecognitionEvent & { actualRevenue: number; actualCost: number; accruedRevenue: number; accruedCost: number; bihRevenue: number; bihCost: number };

/** Invoice scope is respected: an invoice for an unlaunched assignment cannot clear another assignment's ACC. */
export function mediaInvoiceCoverage(input: MediaBucketInput, units = buildRecognitionEvents({ ...input, includeNotLive: true })): Map<string, number> {
  const invoices = new Map((input.invoices ?? []).filter(i => i.issue_date && i.issue_date <= input.today && isActiveInvoiceForFinancialTotals(i)).map(i => [i.id, i]));
  const coverage = new Map<string, number>();
  const lines = new Map(input.lines.map(line => [line.id, line]));
  // Determine invoice coverage in invoice currency. A negotiated FX rate must
  // not turn a fully invoiced foreign-currency service into a partial invoice.
  const nativeUnits = new Map(buildRecognitionEvents({ ...input, includeNotLive: true,
    rates: new Map([...input.rates.keys()].map(code => [code, 1])),
    lines: input.lines.map(line => ({ ...line, revenue_fx_override: null, cost_fx_override: null })),
  }).map(unit => [unit.unit_id!, unit]));
  // Apply the most specific invoice allocations first, then only remaining capacity.
  const scope = (i: MediaInvoiceItem) => i.assignment_post_schedule_id ? 0 : i.assignment_deliverable_id ? 1 : 2;
  const items = [...input.invoiceItems ?? []].sort((a,b) => scope(a) - scope(b) || a.id.localeCompare(b.id));
  for (const item of items) {
    const invoice = invoices.get(item.invoice_id);
    if (!invoice) continue;
    const matched = units.filter(unit =>
      (!invoice.campaign_header_id || unit.campaign_header_id === invoice.campaign_header_id) &&
      (item.assignment_post_schedule_id ? unit.assignment_post_schedule_id === item.assignment_post_schedule_id :
        item.assignment_deliverable_id ? unit.assignment_deliverable_id === item.assignment_deliverable_id :
          !!item.campaign_line_id && unit.campaign_line_id === item.campaign_line_id));
    const invoiceCurrency = (invoice.currency || "EGP").trim().toUpperCase();
    const values = matched.map(unit => {
      const line = lines.get(unit.campaign_line_id!)!;
      const from = resolveLineRevenueCurrency(line, input.campaignCurrencies.get(line.campaign_header_id) || "EGP");
      return creatorFxAmount(nativeUnits.get(unit.unit_id!)!.revenue, {
        from, to: invoiceCurrency, sourceRateToEgp: requireReportingRate(input.rates, from),
        targetRateToEgp: requireReportingRate(input.rates, invoiceCurrency), override: line.revenue_fx_override,
      });
    });
    const capacity = matched.map((unit, index) => Math.max(0, values[index] * (1 - (coverage.get(unit.unit_id!) ?? 0))));
    const total = capacity.reduce((a,b) => a+b, 0);
    if (!total) continue;
    const billed = Math.min(total, Math.max(0, Number(item.revenue_before_vat ?? item.line_total ?? 0)));
    let cumulative = 0, allocated = 0;
    matched.forEach((unit, index) => {
      cumulative += capacity[index];
      const target = roundMoney(billed * cumulative / total);
      if (values[index] > 0) coverage.set(unit.unit_id!, Math.min(1, (coverage.get(unit.unit_id!) ?? 0) + (target - allocated) / values[index]));
      allocated = target;
    });
  }
  return coverage;
}

/** Mutually exclusive operational buckets, before VAT. Payments never determine the category. */
export function buildMediaFinancialBuckets(input: MediaBucketInput): MediaBucketEvent[] {
  const units = buildRecognitionEvents({ ...input, includeNotLive: true });
  const coverage = input.invoiceCoverage ?? mediaInvoiceCoverage(input, units);
  return units.map(unit => {
    const live = !!unit.date;
    const fraction = live ? coverage.get(unit.unit_id!) ?? 0 : 0;
    const actualRevenue = roundMoney(unit.revenue * fraction);
    const actualCost = roundMoney(unit.cost * fraction);
    return { ...unit, actualRevenue, actualCost,
      accruedRevenue: live ? roundMoney(unit.revenue - actualRevenue) : 0,
      accruedCost: live ? roundMoney(unit.cost - actualCost) : 0,
      bihRevenue: live ? 0 : unit.revenue, bihCost: live ? 0 : unit.cost };
  });
}
