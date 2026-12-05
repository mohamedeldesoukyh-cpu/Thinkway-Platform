// Inherits its client boundary from the enclosing Media workspace.
import {useState} from 'react';
import {mediaSettlementUrl} from '@/features/accounting/media-handoff';
import type {CollectionsPageData} from '../redesign-data';
export function AdvanceReceiptForm({data,selectedClient}:{data:CollectionsPageData;selectedClient:string}) {
 const [client,setClient]=useState(selectedClient);
 return <section className="tw-c"><h3>Prepare an advance receipt</h3><label className="tw-f">Client<select className="tw-in" value={client} onChange={e=>setClient(e.target.value)}><option value="">Select client…</option>{data.clients.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 <p className="tw-note">Enter the amount, currency, bank and reference in Accounting. Allocate available invoices there; the remainder stays an advance until allocated. Posting updates Media automatically.</p>
 {client&&<a className="tw-b pri" target="_blank" rel="noopener" href={mediaSettlementUrl({kind:'receipt',client})}>Prepare advance in Accounting ↗</a>}</section>;
}
