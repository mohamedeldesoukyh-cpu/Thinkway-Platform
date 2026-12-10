import { computeClientBilling } from "./client-billing-commercial";
import { roundMoney } from "@/lib/vat/calculations";

type CommercialAmounts = {
  revenue_before_vat: number;
  cost_before_vat: number;
  usage_rights_amount: number;
  usage_rights_cost: number;
  agency_fee_percent: number;
};

export function commercialWorkspaceLineTotals(draft: CommercialAmounts) {
  const billing = computeClientBilling({ revenueBeforeVat: draft.revenue_before_vat,
    costBeforeVat: draft.cost_before_vat, usageRightsAmount: draft.usage_rights_amount,
    usageRightsCost: draft.usage_rights_cost, agencyFeePercent: draft.agency_fee_percent, vatPercent: 0 });
  const totalCost = roundMoney(draft.cost_before_vat + draft.usage_rights_cost);
  return { revenue: billing.revenueBeforeVat, ur: billing.usageRightsAmount,
    af: billing.agencyFeeAmount, billable: billing.taxableBase, cost: totalCost,
    gp: billing.gp, gpPct: billing.marginPercent,
    markupPct: totalCost > 0 ? billing.gp / totalCost * 100 : null };
}

export function commercialWorkspaceTotals(drafts: CommercialAmounts[]) {
  const totals = drafts.reduce((sum, draft) => {
    const row = commercialWorkspaceLineTotals(draft);
    for (const key of ["revenue", "ur", "af", "billable", "cost", "gp"] as const) sum[key] = roundMoney(sum[key] + row[key]);
    return sum;
  }, { revenue: 0, ur: 0, af: 0, billable: 0, cost: 0, gp: 0 });
  return { ...totals, gpPct: totals.billable > 0 ? totals.gp / totals.billable * 100 : 0,
    markupPct: totals.cost > 0 ? totals.gp / totals.cost * 100 : null };
}
