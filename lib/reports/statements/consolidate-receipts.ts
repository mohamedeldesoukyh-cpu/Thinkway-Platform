import {formatDocumentNumberForDisplay} from '@/lib/documents/format-document-number';
import {roundMoney} from '@/lib/analytics/aggregations/round';
import type {RawLedgerLine} from './ledger-utils';
export type ReceiptLedgerLine = RawLedgerLine & {receipt_id?:string|null;invoice_number?:string|null;receipt_description?:string|null};
/** Group only allocations linked to the same Accounting voucher, never matching amounts or references. */
export function consolidateReceiptLines(lines:ReceiptLedgerLine[]):RawLedgerLine[]{
 const groups=new Map<string,ReceiptLedgerLine[]>();
 lines.forEach((line,index)=>{const key=line.kind==='payment'&&line.receipt_id?JSON.stringify([line.receipt_id,line.currency,line.date]):`line:${index}`;groups.set(key,[...(groups.get(key)??[]),line]);});
 return [...groups.values()].map(rows=>{
  const first=rows[0];if(first.kind!=='payment'||!first.receipt_id)return first;
  const invoices=[...new Set(rows.map(r=>r.invoice_number?formatDocumentNumberForDisplay(r.invoice_number):null).filter(Boolean))];
  const campaigns=[...new Set(rows.map(r=>r.campaign_name).filter(Boolean))];
  return {...first,document_number:formatDocumentNumberForDisplay(first.document_number).replace(/^(RV|RC|PAY)-(?=\d)/i,'Rev-'),credit:roundMoney(rows.reduce((sum,r)=>sum+r.credit,0)),campaign_name:[first.receipt_description,invoices.length?`Settles ${invoices.join(', ')}`:null,...campaigns].filter(Boolean).join(' / ')||null};
 });
}
