import type { CampaignLineBillingStatus } from "@/lib/domains/campaign/types";

/**
 * Canonical metric definitions for Thinkway executive analytics.
 * All dashboards must align with these semantics.
 */

export const METRIC_DEFINITIONS = {
  revenue:
    "Recognized live-ad revenue (Rev + UR Rev + AF), excluding VAT, converted to EGP.",
  achieved_revenue:
    "Revenue recognized on confirmed ad live dates; approval or billing alone does not qualify.",
  unachieved_revenue: "BIH: workspace service not yet completed/went live, including advance-invoiced work.",
  invoiced_revenue:
    "Revenue linked to invoice line items (invoice_line_items.revenue_before_vat).",
  collected_revenue: "Cash collected against client invoices (amount_paid).",
  outstanding_revenue: "Invoiced revenue minus collected (open AR).",
  gp: "Recognized gross profit = live-ad revenue − matching vendor cost − matching UR cost.",
  margin_percent: "GP ÷ billable revenue × 100 when revenue > 0.",
  vendor_payable: "Unpaid vendor / influencer obligations.",
  remaining_to_invoice: "ACC: completed/went-live service not yet invoiced within its assignment/post scope.",
  budget_amount: "Approved PO / budget envelope (future-ready).",
  actual_amount: "Consumed PO / actual spend (future-ready).",
  budget_variance: "Operational PO budget − consumed (distinct from planning budgets).",
  planning_revenue_budget: "Approved planning revenue budget (budget_lines).",
  planning_variance: "Actual revenue − planning revenue budget.",
} as const;

/** Legacy operational achievement; not the financial revenue-recognition rule. */
export const ACHIEVED_LINE_STATUSES = new Set<CampaignLineBillingStatus>([
  "approved",
  "moved_to_billing",
  "partially_invoiced",
  "invoiced",
  "partially_paid",
  "paid",
  "closed",
]);

export const INVOICED_LINE_STATUSES = new Set<CampaignLineBillingStatus>([
  "invoiced",
  "partially_invoiced",
  "partially_paid",
  "paid",
  "closed",
]);
