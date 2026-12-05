// Inherits AccountingConsole's client boundary.

import {useRef,useState} from 'react';
import {formatDocumentNumberForDisplay} from '@/lib/documents/format-document-number';
import {accountingRead,accountingWrite} from './allocation-controls';
import {CostInvoiceGroups} from './cost-invoice-groups';
import {costInvoiceCsv,postReviewedCosts,type BulkCost,type ReviewedCost,type CostFx} from './cost-invoice-bulk-model';

export function CostInvoiceBulk<T extends BulkCost>({rows,company,canManage,loading,onReview,onBusyChange,onPosted}:{rows:T[];company:string;canManage:boolean;loading:boolean;onReview:(row:T)=>void;onBusyChange:(busy:boolean)=>void;onPosted:()=>void}){
 const [ids,setIds]=useState(new Set<string>()),[busy,setBusy]=useState(false),[review,setReview]=useState<ReviewedCost[]|null>(null),[confirmed,setConfirmed]=useState(false),[errors,setErrors]=useState<{id:string;message:string}[]>([]),[notice,setNotice]=useState('');
 const running=useRef(false);
 const selected=rows.filter(r=>ids.has(r.id)),drafts=selected.filter(r=>r.status==='draft');
 function toggle(values:string[],checked:boolean){if(busy||loading)return;setReview(null);setConfirmed(false);setIds(old=>{const next=new Set(old);for(const id of values){if(checked)next.add(id);else next.delete(id);}return next;});}
 function lock(value:boolean){running.current=value;setBusy(value);onBusyChange(value);}
 async function prepare(){
  if(running.current||loading||!canManage||!drafts.length)return;lock(true);setErrors([]);setNotice('');setConfirmed(false);
  const ready:ReviewedCost[]=[],failed:{id:string;message:string}[]=[];
  try{for(const row of drafts){try{const fx:CostFx=await accountingRead({mode:'cost-fx',company,id:row.id});ready.push({row,fx});}catch(e){failed.push({id:row.id,message:e instanceof Error?e.message:'Could not preview this draft'});}}setReview(ready);setErrors(failed);}finally{lock(false);}
 }
 async function post(){
  if(running.current||loading||!canManage||!confirmed||!review?.length)return;lock(true);
  try{const result=await postReviewedCosts(company,review,accountingWrite);setIds(old=>new Set([...old].filter(id=>!result.posted.includes(id))));setErrors(old=>[...old,...result.failures]);setNotice(result.posted.length+' posted; '+result.failures.length+' failed. Failed invoices remain selected.');setReview(null);setConfirmed(false);onPosted();}finally{lock(false);}
 }
 function download(){const url=URL.createObjectURL(new Blob([costInvoiceCsv(selected)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='selected-cost-invoices.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <>
  <div className="tw-ac-setup-panel" style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap',background:'#f4f8fb',marginTop:16}}>
   <label className="tw-ac-check"><input type="checkbox" disabled={busy||loading||!rows.length} checked={!!rows.length&&selected.length===rows.length} ref={el=>{if(el)el.indeterminate=selected.length>0&&selected.length<rows.length;}} onChange={e=>toggle(rows.map(r=>r.id),e.target.checked)}/>Select all on this page</label>
   <strong>{selected.length} selected · {drafts.length} drafts</strong>
   <button className="tw-ac-button" disabled={busy||loading||!selected.length} onClick={()=>toggle(rows.map(r=>r.id),false)}>Clear selection</button>
   <button className="tw-ac-button" disabled={busy||loading||!selected.length} onClick={download}>Export selected (CSV)</button>
   {canManage&&<button className="tw-ac-button tw-ac-primary" disabled={busy||loading||!drafts.length} onClick={()=>void prepare()}>{busy?'Processing…':'Review & post selected drafts'}</button>}
   <small>Selection is for this page. Posted costs are exportable and will not be posted again.</small>
  </div>
  {notice&&<p role="status">{notice}</p>}
  {!!errors.length&&<div role="alert" className="tw-ac-error"><strong>Some invoices need attention</strong><ul>{errors.map((e,i)=><li key={e.id+i}>{formatDocumentNumberForDisplay(rows.find(r=>r.id===e.id)?.number??'Draft')} · {rows.find(r=>r.id===e.id)?.vendor_name}: {e.message}</li>)}</ul></div>}
  {review&&<section className="tw-ac-setup-panel" aria-label="Review selected drafts">
   <h3>Review {review.length} saved drafts before posting</h3><p>Approval creates the cost and vendor payable in Accounting. Already posted invoices are excluded.</p>
   <div className="tw-ac-journal-table-scroll"><table className="tw-ac-journal-table"><thead><tr><th>Vendor / campaign</th><th>Description / supporting reference</th><th>Cost / VAT</th><th>Accounting amounts</th></tr></thead><tbody>{review.map(({row:r,fx})=><tr key={r.id}><td>{r.vendor_name}<small>{r.campaign_name}</small></td><td>{r.description}<small>{r.supporting_reference}</small></td><td>{r.currency} {r.net} + {r.tax}<small>{r.supplier_number?'Supplier invoice: '+r.supplier_number:'Internal cost - supplier invoice pending'}</small></td><td>Rate {fx.rate}<small>Debit cost {fx.net} · Debit tax {fx.tax}</small><small>Credit payable {fx.total} {fx.base}</small></td></tr>)}</tbody></table></div>
   <label className="tw-ac-check"><input type="checkbox" checked={confirmed} disabled={busy||loading} onChange={e=>setConfirmed(e.target.checked)}/>I reviewed these saved costs, supporting references and tax treatment.</label>
   <button className="tw-ac-button tw-ac-primary" disabled={busy||loading||!confirmed||!review.length||!canManage} onClick={()=>void post()}>Approve & post {review.length} drafts</button>{' '}
   <button className="tw-ac-button" disabled={busy||loading} onClick={()=>{setReview(null);setConfirmed(false);}}>Cancel</button>
  </section>}
  <CostInvoiceGroups rows={rows} onReview={onReview} selection={{ids,disabled:busy||loading,toggle}}/>
 </>;
}
