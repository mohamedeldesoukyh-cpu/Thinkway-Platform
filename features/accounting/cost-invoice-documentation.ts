export type CostDocumentation={status?:string;supplier_invoice_not_expected?:boolean};
export function costDisplayStatus(row:CostDocumentation){
 return row.status==='internal'&&row.supplier_invoice_not_expected?'no_invoice':row.status??'draft';
}
export function supplierInvoiceNote(row:CostDocumentation){
 return row.status==='internal'&&row.supplier_invoice_not_expected?'Supplier will not issue an invoice':'Supplier invoice pending';
}
