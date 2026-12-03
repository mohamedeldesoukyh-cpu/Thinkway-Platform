import { aggregateCampaignDisplayFinancials, resolveLineCostAmount, type CampaignLineCommercialFxInput } from "@/lib/campaigns/campaign-display-financials";
import { distributeAmountByWeights } from "@/lib/assignments/commercial-calculations";
import { resolveClientTaxableBase } from "@/lib/assignments/client-billing-commercial";
import { resolveReportCommercial } from "./report-commercial";

export type RecognitionLine = CampaignLineCommercialFxInput & { id: string; campaign_header_id: string; status?: string; metadata?: Record<string, unknown> | null };
export type RecognitionDeliverable = {
  platform?: string; deliverable_type?: string; id: string; campaign_line_id: string; quantity: number; live_date: string | null;
  revenue_before_vat: number; cost_before_vat: number; usage_rights_amount: number;
  usage_rights_cost: number; agency_fee_amount: number; metadata?: Record<string, unknown> | null;
};
export type RecognitionPost = {
  id: string; assignment_deliverable_id: string; live_date: string | null; status: string;
  revenue_before_vat: number; cost_before_vat: number;
};
export type RecognitionPublication = {
  views?: number | null; plays?: number | null; likes?: number | null; comments?: number | null; shares?: number | null; engagement_views?: number | null;
  id?: string; campaign_line_id?: string | null; platform?: string; publication_type?: string; content_url?: string | null;
  assignment_deliverable_id: string | null; assignment_post_schedule_id: string | null;
  publication_date: string | null; status: string;
};
export type RecognitionEvent = { unit_id?: string; assignment_deliverable_id?: string; assignment_post_schedule_id?: string; campaign_line_id?: string; campaign_header_id: string; date: string; revenue: number; cost: number; gp: number; base_revenue?: number; ur_rev?: number; agency_fees?: number };
const LIVE = new Set(["posted", "published", "live", "verified"]);

/** A planned date, commercial approval, invoice, or payment is not proof of going live. */
export function buildRecognitionEvents(input: {
  lines: RecognitionLine[]; deliverables: RecognitionDeliverable[]; posts: RecognitionPost[];
  publications: RecognitionPublication[]; rates: ReadonlyMap<string, number>;
  campaignCurrencies: ReadonlyMap<string, string>; today: string;
  includeNotLive?: boolean;
}): RecognitionEvent[] {
  const events: RecognitionEvent[] = [];
  const dateOnly = (date: string | null | undefined) => {
    const value = date?.slice(0, 10);
    return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && value <= input.today ? value : null;
  };
  for (const line of input.lines) {
    if (line.status === "cancelled") continue;
    const lineEvents: RecognitionEvent[] = [];
    const children = input.deliverables.filter(d => d.campaign_line_id === line.id).sort((a, b) => a.id.localeCompare(b.id));
    if (!children.length) {
      const date = dateOnly(typeof line.metadata?.went_live_date === "string" ? line.metadata.went_live_date : null);
      if (input.includeNotLive || date && line.metadata?.went_live === true) {
        const f = resolveReportCommercial(line, input.rates, input.campaignCurrencies.get(line.campaign_header_id));
        events.push({ unit_id: line.id, campaign_line_id: line.id, campaign_header_id: line.campaign_header_id, date: line.metadata?.went_live === true ? date ?? "" : "",
          revenue: Math.round((f.revenue + f.ur_rev + f.agency_fees) * 100) / 100,
          base_revenue: f.revenue, ur_rev: f.ur_rev, agency_fees: f.agency_fees, cost: f.cost, gp: f.gp });
      }
      continue;
    }
    const weights = (pick: (d: RecognitionDeliverable) => number) => {
      const values = children.map(d => Math.max(0, Number(pick(d)) || 0));
      return values.some(v => v > 0) ? values : children.map(d => Math.max(1, d.quantity));
    };
    const baseRevenue = Number(line.revenue_before_vat ?? line.revenue ?? 0);
    const ur = Number(line.usage_rights_amount ?? 0);
    const fee = resolveClientTaxableBase({ revenueBeforeVat: baseRevenue, usageRightsAmount: ur,
      agencyFeeAmount: line.agency_fee_amount, agencyFeePercent: Number(line.agency_fee_percent ?? 0) }) - baseRevenue - ur;
    // Allocate authoritative line totals, preserving negotiated FX and cent rounding.
    const revenues = distributeAmountByWeights(baseRevenue, weights(d => d.revenue_before_vat));
    const costs = distributeAmountByWeights(resolveLineCostAmount(line), weights(d => d.cost_before_vat));
    const urs = distributeAmountByWeights(ur, weights(d => d.usage_rights_amount));
    const urCosts = distributeAmountByWeights(Number(line.usage_rights_cost ?? 0), weights(d => d.usage_rights_cost));
    const fees = distributeAmountByWeights(fee, weights(d => d.agency_fee_amount));
    children.forEach((child, i) => {
      const posts = input.posts.filter(p => p.assignment_deliverable_id === child.id).sort((a, b) => a.id.localeCompare(b.id));
      const units = posts.length ? posts : Array.from({ length: Math.max(1, child.quantity || 1) }, (_, index) => ({ id: `${child.id}:${index}`, assignment_deliverable_id: child.id,
        live_date: child.live_date, status: String(child.metadata?.workflow_status ?? "draft"),
        revenue_before_vat: child.revenue_before_vat, cost_before_vat: child.cost_before_vat }));
      const unitWeights = (key: "revenue_before_vat" | "cost_before_vat") => {
        const values = units.map(p => Math.max(0, Number(p[key]) || 0));
        return values.some(v => v > 0) ? values : units.map(() => 1);
      };
      const revWeights = unitWeights("revenue_before_vat");
      const rev = distributeAmountByWeights(revenues[i], revWeights);
      const cost = distributeAmountByWeights(costs[i], unitWeights("cost_before_vat"));
      const urRev = distributeAmountByWeights(urs[i], revWeights);
      const urCost = distributeAmountByWeights(urCosts[i], unitWeights("cost_before_vat"));
      const af = distributeAmountByWeights(fees[i], revWeights);
      // Manual dates and Performance publications synchronize this persisted state atomically.
      const dates = units.map(unit => LIVE.has(unit.status) ? dateOnly(unit.live_date) : null);
      units.forEach((unit, j) => {
        const assignmentDate = typeof line.metadata?.went_live_date === "string" ? line.metadata.went_live_date : null;
        const date = line.metadata?.went_live === false ? null : assignmentDate ? dateOnly(assignmentDate) : dates[j];
        const financials = resolveReportCommercial({ ...line, currency_code: line.currency_code || input.campaignCurrencies.get(line.campaign_header_id) || "EGP",
            revenue_before_vat: rev[j], usage_rights_amount: urRev[j], agency_fee_amount: af[j], agency_fee_percent: 0,
            cost_received: cost[j], cost_before_vat: cost[j], usage_rights_cost: urCost[j] }, input.rates);
        lineEvents.push({ unit_id: unit.id, assignment_deliverable_id: child.id, assignment_post_schedule_id: posts.length ? unit.id : undefined, campaign_line_id: line.id, campaign_header_id: line.campaign_header_id, date: date ?? "",
          revenue: Math.round((financials.revenue + financials.ur_rev + financials.agency_fees) * 100) / 100,
          base_revenue: financials.revenue, ur_rev: financials.ur_rev, agency_fees: financials.agency_fees,
          gp: financials.gp, cost: financials.cost });
      });
    });
    // Converting each allocated post separately can create phantom cents. Keep
    // the allocation equal to the workspace total, including non-live units.
    const total = aggregateCampaignDisplayFinancials({ lines: [{ ...line,
      currency_code: line.currency_code || input.campaignCurrencies.get(line.campaign_header_id) || "EGP" }],
      displayCurrency: "EGP", rateToEgpByCurrency: input.rates });
    const last = lineEvents[lineEvents.length - 1];
    if (last) {
      const cents = (value: number) => Math.round(value * 100) / 100;
      last.revenue = cents(last.revenue + total.revenue - lineEvents.reduce((n, e) => n + e.revenue, 0));
      last.cost = cents(last.cost + total.revenue - total.gp - lineEvents.reduce((n, e) => n + e.cost, 0));
      last.gp = cents(last.revenue - last.cost);
      const components = resolveReportCommercial(line, input.rates, input.campaignCurrencies.get(line.campaign_header_id));
      for (const key of ["ur_rev", "agency_fees"] as const) {
        last[key] = cents((last[key] ?? 0) + components[key] - lineEvents.reduce((n, event) => n + (event[key] ?? 0), 0));
      }
      last.base_revenue = cents(last.revenue - (last.ur_rev ?? 0) - (last.agency_fees ?? 0));
    }
    events.push(...lineEvents.filter(e => input.includeNotLive || !!e.date));
  }
  return events;
}
