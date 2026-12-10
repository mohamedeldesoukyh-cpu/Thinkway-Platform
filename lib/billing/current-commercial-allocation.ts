import { resolveClientBillableAmount } from "./client-billable-amount";

type Commercial = {
  revenue_before_vat?: number | null; usage_rights_amount?: number | null;
  agency_fee_amount?: number | null; agency_fee_percent?: number | null;
  revenue_vat_percent?: number | null; revenue_vat_exempt?: boolean | null;
};
type Allocation = Commercial & {
  id: string; quantity?: number | null; billable_amount?: number | null;
  invoiced_amount?: number | null; remaining_amount?: number | null;
  locked_at?: string | null; invoice_line_item_id?: string | null;
  billing_status?: string;
};
const money = (n: number) => Math.round(n * 100) / 100;
export const hasIssuedAllocation = (row: Allocation) =>
  Boolean(row.locked_at || row.invoice_line_item_id) || Number(row.invoiced_amount ?? 0) > 0;

/** Cumulative rounding keeps all allocated cents equal to the authoritative total. */
function shares(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  let running = 0;
  return weights.map(weight => {
    const prior = money(total * running / sum);
    running += weight;
    return money(money(total * running / sum) - prior);
  });
}

/** Package amounts belong to the assignment, not its historical child allocations.
 * Issued allocations are immutable here; corrections use the invoice workflow.
 */
export function currentPackageDeliverables<T extends Allocation>(
  line: Commercial & { pricing_mode?: string | null; revenue?: number | null }, rows: T[],
): T[] {
  if (line.pricing_mode !== "package" || !rows.length || rows.some(hasIssuedAllocation)) return rows;
  const active = rows.filter(r => !["cancelled", "disputed"].includes(r.billing_status ?? ""));
  if (!active.length) return rows;
  const weights = active.map(r => Math.max(1, Number(r.quantity ?? 1)));
  const revenue = Number(line.revenue_before_vat ?? line.revenue ?? 0);
  const ur = Number(line.usage_rights_amount ?? 0);
  const fee = Number(line.agency_fee_amount ?? money((revenue + ur) * Number(line.agency_fee_percent ?? 0) / 100));
  const revShares = shares(revenue, weights), urShares = shares(ur, weights), feeShares = shares(fee, weights);
  const projected = new Map(active.map((row, i) => {
    const billable = money(revShares[i] + urShares[i] + feeShares[i]);
    return [row.id, { ...row, revenue_before_vat: revShares[i], usage_rights_amount: urShares[i],
      agency_fee_amount: feeShares[i], agency_fee_percent: Number(line.agency_fee_percent ?? 0),
      revenue_vat_percent: line.revenue_vat_percent ?? row.revenue_vat_percent,
      revenue_vat_exempt: line.revenue_vat_exempt ?? row.revenue_vat_exempt,
      billable_amount: billable, remaining_amount: billable }];
  }));
  return rows.map(row => projected.get(row.id) ?? row);
}

/** Apply the parent's current amount in both directions, including a reduction to zero. */
export function currentDeliverablePosts<T extends Allocation>(parent: Allocation, rows: T[]): T[] {
  if (!rows.length || hasIssuedAllocation(parent) || rows.some(hasIssuedAllocation)) return rows;
  const weights = rows.map(row => Math.max(0, Number(row.revenue_before_vat ?? 0)));
  if (!weights.some(Boolean)) weights.fill(1);
  const billable = shares(resolveClientBillableAmount(parent), weights);
  const revenue = shares(Number(parent.revenue_before_vat ?? 0), weights);
  return rows.map((row, i) => ({ ...row, revenue_before_vat: revenue[i],
    billable_amount: billable[i], remaining_amount: billable[i] }));
}
