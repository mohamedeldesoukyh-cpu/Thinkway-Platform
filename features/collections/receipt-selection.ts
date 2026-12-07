import type { CollectionInvoiceRow } from '@/lib/collections/queries/load-collection-invoices';
export type ReceiptFilters = {client: string; campaign: string; brand: string};
export function receiptInvoices(rows: CollectionInvoiceRow[], filters: ReceiptFilters) {
 const matches = (value: string | null | undefined, query: string) => (value ?? '').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
 return rows.filter(row => row.outstanding > 0 && matches(row.client_name, filters.client) && matches(row.campaign_name, filters.campaign) && matches(row.brand_name, filters.brand));
}
export function sameReceiptScope(a: CollectionInvoiceRow, b: CollectionInvoiceRow) { return a.client_id === b.client_id && a.currency === b.currency; }
export function receiptSelection(rows: CollectionInvoiceRow[], ids: string[]) {
 const selected = rows.filter(row => ids.includes(row.id) && row.outstanding > 0);
 const valid = selected.length > 0 && selected.length <= 100 && selected.every(row => sameReceiptScope(row, selected[0]));
 return {selected,valid,total:selected.reduce((sum,row)=>sum+Math.round(row.outstanding*100),0)/100};
}
