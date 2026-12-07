// Inherits its client boundary from the enclosing Media workspace.
import {useState} from 'react';
import {groupReceiptHistory} from '../receipt-history';
import {formatDocumentNumberForDisplay as documentLabel} from '@/lib/documents/format-document-number';
import {dateLabel,money,type CollectionPayment,type CollectionsPageData} from '../redesign-data';
export function CollectionPaymentHistory({payments,invoices,clients=[]}:{payments:CollectionPayment[];invoices:CollectionsPageData['invoices'];clients?:CollectionsPageData['clients'];campaigns?:NonNullable<CollectionsPageData['campaigns']>}) {
 const [search,setSearch]=useState('');
 const rows=groupReceiptHistory(payments).filter(p=>[p.document_number,p.reference_number,clients.find(c=>c.id===p.client_id)?.name,...p.invoiceIds.map(id=>invoices.find(i=>i.id===id)?.document_number)].join(' ').toLowerCase().includes(search.toLowerCase()));
 return <section className="tw-c"><div className="tw-ch"><h3>Receipt history</h3><input className="tw-in" aria-label="Search receipts" placeholder="Receipt, client or reference…" value={search} onChange={e=>setSearch(e.target.value)}/></div>
 <p className="tw-note">Media shows the recorded result. Open Accounting to review allocations, apply an advance, refund or reverse a receipt. A reversal restores the invoice balance; it does not send money back to the bank.</p>
 <div style={{overflowX:'auto'}}><table style={{width:'100%'}}><thead><tr>{['Receipt','Client / invoice','Date','Amount','Bank','Reference / notes','Status','Action'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(p=><tr key={p.id}><td>{documentLabel(p.document_number)}</td><td>{clients.find(c=>c.id===p.client_id)?.name}<small className="block">{p.invoiceIds.map(id=>documentLabel(invoices.find(i=>i.id===id)?.document_number)).join(' · ')}{p.hasAdvance?' · Unallocated advance':''}</small></td><td>{dateLabel(p.paid_at)}</td><td>{p.currency} {money(p.amount)}</td><td>{p.metadata?.receiving_account?.name??'See Accounting voucher'}</td><td>{p.metadata?.bank_reference||p.reference_number}<small className="block">{p.notes}</small></td><td>{p.status}</td><td><a className="tw-b" target="_blank" rel="noopener" href={'/accounting?mediaReceipt='+p.id+'#receipts'}>Open Accounting ↗</a></td></tr>)}{!rows.length&&<tr><td colSpan={8}>No matching receipts.</td></tr>}</tbody></table></div></section>;
}
