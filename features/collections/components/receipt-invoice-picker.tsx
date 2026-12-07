// Inherits the client boundary from the Collections workspace.
import {useState} from 'react';
import {mediaSettlementUrl} from '@/features/accounting/media-handoff';
import {formatDocumentNumberForDisplay as documentLabel} from '@/lib/documents/format-document-number';
import type {CollectionInvoiceRow} from '@/lib/collections/queries/load-collection-invoices';
import {receiptInvoices,receiptSelection,sameReceiptScope,type ReceiptFilters} from '../receipt-selection';
import {money,dateLabel} from '../redesign-data';

export function ReceiptInvoicePicker({invoices,preferred=''}:{invoices:CollectionInvoiceRow[];preferred?:string}) {
 const [filters,setFilters]=useState<ReceiptFilters>({client:'',campaign:'',brand:''});
 const [ids,setIds]=useState<string[]>(preferred?[preferred]:[]);
 const visible=receiptInvoices(invoices,filters);
 const {selected,valid,total}=receiptSelection(invoices,ids);
 const scope=selected[0];
 const eligible=visible.filter(row=>!scope||sameReceiptScope(scope,row));
 const canSelectAll=eligible.length>0&&new Set([...selected.map(row=>row.id),...eligible.map(row=>row.id)]).size<=100&&eligible.every(row=>sameReceiptScope(row,eligible[0]));
 const allSelected=canSelectAll&&eligible.every(row=>ids.includes(row.id));
 function filter(key:keyof ReceiptFilters,value:string){setFilters(previous=>({...previous,[key]:value}));}
 return <section className="tw-c" aria-label="Select invoices for one receipt">
  <div className="tw-ch"><strong>Select invoices</strong><span className="tw-cs">One client · one currency · one receipt</span></div>
  <div className="receipt-invoice-filters">{(['client','campaign','brand'] as const).map(key=><label key={key} className="tw-f">{key[0].toUpperCase()+key.slice(1)} name<input className="tw-in" aria-label={`Filter invoices by ${key}`} placeholder={`Search ${key}…`} value={filters[key]} onChange={e=>filter(key,e.target.value)}/></label>)}<button type="button" className="tw-b" onClick={()=>{setFilters({client:'',campaign:'',brand:''});}}>Clear filters</button></div>
  <p className="tw-note" id="receipt-selection-help">{scope?`Selecting ${scope.client_name} · ${scope.currency}. Clear selection to choose another client.`:'Filter by any name above, then select invoices. Only invoices for the same client and currency can be combined.'}</p>
  <div className="receipt-invoice-scroll"><table className="receipt-invoice-table"><thead><tr><th><label className="receipt-check"><input type="checkbox" aria-label="Select all matching invoices" aria-describedby="receipt-selection-help" disabled={!canSelectAll} checked={allSelected} onChange={()=>setIds(current=>allSelected?current.filter(id=>!eligible.some(row=>row.id===id)):[...new Set([...current,...eligible.map(row=>row.id)])].slice(0,100))}/></label></th><th>Invoice</th><th>Client name</th><th>Brand</th><th>Campaign name</th><th>Due date</th><th>Outstanding</th></tr></thead><tbody>{visible.map(row=>{const disabled=!!scope&&!sameReceiptScope(scope,row)||selected.length>=100&&!ids.includes(row.id);return <tr key={row.id} data-selected={ids.includes(row.id)}><td><label className="receipt-check"><input type="checkbox" aria-label={`Select ${documentLabel(row.document_number)}`} disabled={disabled} checked={selected.some(item=>item.id===row.id)} onChange={e=>setIds(current=>e.target.checked?[...current,row.id]:current.filter(id=>id!==row.id))}/></label></td><td><strong>{documentLabel(row.document_number)}</strong>{disabled&&<small>Different client/currency or selection limit reached</small>}</td><td>{row.client_name}</td><td>{row.brand_name||'—'}</td><td>{row.campaign_name||'—'}</td><td>{dateLabel(row.due_date)}</td><td className="receipt-invoice-amount">{row.currency} {money(row.outstanding)}</td></tr>;})}</tbody></table>{!visible.length&&<p className="tw-note">No open invoices match these filters.</p>}</div>
  <div className="tw-ch receipt-selection-footer"><span role="status">{selected.length} selected{selected.some(row=>!visible.includes(row))&&` (${selected.filter(row=>!visible.includes(row)).length} hidden by filters)`}{valid&&<> · <strong>{scope.currency} {money(total)}</strong></>}</span><button type="button" className="tw-b" disabled={!selected.length} onClick={()=>setIds([])}>Clear selection</button><span className="tw-sp"/>{valid?<a className="tw-b pri" href={mediaSettlementUrl({kind:'receipt',invoices:selected.map(row=>row.id)})}>Prepare one receipt →</a>:<button className="tw-b pri" disabled>Prepare one receipt →</button>}</div>
  <p className="tw-note">Review the receipt amount, bank and selected allocations in Accounting, then Save &amp; post.</p>
 </section>;
}

