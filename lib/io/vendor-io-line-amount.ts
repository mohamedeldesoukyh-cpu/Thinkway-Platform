export type VendorCostLine = {
  cost_received?: number | null; cost_received_currency?: string | null;
  currency_code?: string | null; cost_before_vat?: number | null; cost?: number | null;
  revenue_before_vat?: number | null; revenue?: number | null; fx_rate?: number | null;
};
/** Native supplier amount; existing IO revisions retain their issued currency. */
export function resolveVendorIoLineAmount(line: VendorCostLine, currency?: string): number {
  if (line.cost_received_currency && line.cost_received != null && (!currency || currency === line.cost_received_currency)) return Number(line.cost_received);
  const cost = Number(line.cost_before_vat ?? line.cost ?? 0);
  return cost > 0 ? cost : Number(line.revenue_before_vat ?? line.revenue ?? 0);
}
export function sumVendorIoLineAmounts(lines: VendorCostLine[], currency?: string): number {
  return lines.reduce((sum,line)=>sum+resolveVendorIoLineAmount(line,currency),0);
}
export function resolveVendorIoLineCurrency(line: VendorCostLine) {
  return (line.cost_received != null && line.cost_received_currency) || line.currency_code || 'USD';
}
export function resolveVendorIoTotalDue(storedFee: number, fallbackFee: number, vatAmount: number): number {
  return Math.round(((storedFee || fallbackFee) + vatAmount + Number.EPSILON) * 100) / 100;
}
export function vendorIoCostScale(line: VendorCostLine, currency: string) {
  if (currency !== line.cost_received_currency || currency === line.currency_code || line.cost_received == null) return 1;
  const reportingCost=Number(line.cost_before_vat ?? line.cost ?? 0);
  return reportingCost > 0 ? Number(line.cost_received)/reportingCost : 1 / Number(line.fx_rate || 1);
}
/** Cumulative rounding retains the exact native package amount across its children. */
export function nativeVendorIoRows<T extends { campaign_line_id?: string; quantity?: number; unit_cost?: number; total_cost?: number; cost_before_vat?: number; cost_vat_amount?: number }>(rows: T[], lines: Map<string,VendorCostLine>, currency: string): T[] {
  const running=new Map<string,number>();
  return rows.map(row=>{
    const scale=vendorIoCostScale(lines.get(row.campaign_line_id || '') || {},currency);
    if(scale===1)return row;
    const next={...row};
    for(const field of ['total_cost','cost_before_vat','cost_vat_amount'] as const){
      if(row[field]==null)continue;
      const key=`${row.campaign_line_id}:${field}`, before=running.get(key)||0, after=before+Number(row[field])*scale;
      next[field]=(Math.round(after*100)-Math.round(before*100))/100;running.set(key,after);
    }
    next.unit_cost=Math.round(Number(next.total_cost ?? next.cost_before_vat ?? 0)/Math.max(1,Number(row.quantity||1))*100)/100;
    return next;
  });
}
