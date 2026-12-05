// Inherits its client boundary from the enclosing Media workspace.
import {useState} from 'react';
import {mediaSettlementUrl} from '@/features/accounting/media-handoff';
import {formatDocumentNumberForDisplay} from '@/lib/documents/format-document-number';
import type {CollectionInvoiceRow} from '@/lib/collections/queries/load-collection-invoices';
import type {AnalyticsCurrencyContext} from '@/lib/analytics/types/metrics';
export function PaymentAllocationSection({invoices}:{invoices:CollectionInvoiceRow[];currency:AnalyticsCurrencyContext}) {
 const [id,setId]=useState('');
 return <section className="rounded border p-4"><h3>Prepare receipt in Accounting</h3><label>Invoice<select value={id} onChange={e=>setId(e.target.value)}><option value="">Select an open invoice…</option>{invoices.filter(i=>i.outstanding>0).map(i=><option key={i.id} value={i.id}>{formatDocumentNumberForDisplay(i.document_number)} · {i.client_name}</option>)}</select></label>
 <p>Enter the amount and allocate one or more invoices in Accounting. Save &amp; post updates Collections automatically.</p>{id&&<a target="_blank" rel="noopener" href={mediaSettlementUrl({kind:'receipt',invoice:id})}>Prepare receipt ↗</a>}</section>;
}
