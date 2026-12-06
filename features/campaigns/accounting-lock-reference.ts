import {formatDocumentNumberForDisplay} from '@/lib/documents/format-document-number';
export type AccountingLockReference={source_type:string;source_id:string;number:string|null;journal_id:string;voucher_number:string|null;company_id:string;year_id:string|null};
export const isAccountingLockError=(message:string)=>message.includes('locked by a posted Accounting document')||message.includes('linked document is posted to Accounting');
export function accountingLockLinks(doc:AccountingLockReference){
 const params=new URLSearchParams({company:doc.company_id,journal:doc.journal_id});if(doc.year_id)params.set('year',doc.year_id);
 const journal='/accounting?'+params+'#journals';
 const source=doc.source_type==='client_invoice'?'/billing/invoices/'+doc.source_id:doc.source_type==='internal_cost'?'/accounting?'+new URLSearchParams({company:doc.company_id,cost:doc.source_id,...(doc.year_id?{year:doc.year_id}:{})})+'#costs':null;
 const kind=doc.source_type==='client_invoice'?'Client invoice':doc.source_type==='internal_cost'?'Cost invoice':doc.source_type==='supplier_invoice'?'Supplier invoice':doc.source_type.replaceAll('_',' ');
 return {kind,source,journal,number:formatDocumentNumberForDisplay(doc.number)||kind,voucher:formatDocumentNumberForDisplay(doc.voucher_number)||'Open JV'};
}
