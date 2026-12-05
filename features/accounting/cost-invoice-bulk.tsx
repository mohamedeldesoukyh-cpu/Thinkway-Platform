// Inherits AccountingConsole's client boundary.

import {useRef,useState} from 'react';
import {formatDocumentNumberForDisplay} from '@/lib/documents/format-document-number';
import {accountingRead,accountingWrite} from './allocation-controls';
import {CostInvoiceGroups,costCheckboxStyle} from './cost-invoice-groups';
import {costInvoiceCsv,postReviewedCosts,expectationTargets,updateCostExpectations,type BulkCost,type ReviewedCost,type CostFx} from './cost-invoice-bulk-model';

export function CostInvoiceBulk<T extends BulkCost>({rows,company,canManage,loading,onReview,onBusyChange,onPosted}:{rows:T[];company:string;canManage:boolean;loading:boolean;onReview:(row:T)=>void;onBusyChange:(busy:boolean)=>void;onPosted:()=>void}){
 const [ids,setIds]=useState(new Set<string>()),[busy,setBusy]=useState(false),[review,setReview]=useState<ReviewedCost[]|null>(null),[confirmed,setConfirmed]=useState(false),[errors,setErrors]=useState<{id:string;message:string}[]>([]),[notice,setNotice]=useState('');
 const [expectation,setExpectation]=useState<boolean|null>(null),[reason,setReason]=useState('');
 const running=useRef(false);
 const selected=rows.filter(r=>ids.has(r.id)),drafts=selected.filter(r=>r.status==='draft');
 function toggle(values:string[],checked:boolean){if(busy||loading)return;setReview(null);setExpectation(null);setReason('');setConfirmed(false);setIds(old=>{const next=new Set(old);for(const id of values){if(checked)next.add(id);else next.delete(id);}return next;});}
 function lock(value:boolean){running.current=value;setBusy(value);onBusyChange(value);}
 async function prepare(){
  if(running.current||loading||!canManage||!drafts.length)return;lock(true);setErrors([]);setNotice('');setConfirmed(false);setExpectation(null);
  const ready:ReviewedCost[]=[],failed:{id:string;message:string}[]=[];
  try{for(const row of drafts){try{const fx:CostFx=await accountingRead({mode:'cost-fx',company,id:row.id});ready.push({row,fx});}catch(e){failed.push({id:row.id,message:e instanceof Error?e.message:'Could not preview this draft'});}}setReview(ready);setErrors(failed);}finally{lock(false);}
 }
 async function post(){
  if(running.current||loading||!canManage||!confirmed||!review?.length)return;lock(true);
  try{const result=await postReviewedCosts(company,review,accountingWrite);setIds(old=>new Set([...old].filter(id=>!result.posted.includes(id))));setErrors(old=>[...old,...result.failures]);setNotice(result.posted.length+' posted; '+result.failures.length+' failed. Failed invoices remain selected.');setReview(null);setConfirmed(false);onPosted();}finally{lock(false);}
 }
 async function updateFollowUp(){
  if(running.current||loading||!canManage||expectation===null||reason.trim().length<3)return;lock(true);setErrors([]);setNotice('');
  try{const result=await updateCostExpectations(company,selected,expectation,reason,accountingWrite);setIds(old=>new Set([...old].filter(id=>!result.updated.includes(id))));setErrors(result.failures);setNotice(result.updated.length+' updated; '+result.failures.length+' failed; '+result.skipped+' unchanged. Failed costs remain selected.');setExpectation(null);setReason('');onPosted();}catch(e){setErrors([{id:'',message:e instanceof Error?e.message:'Could not update follow-up'}]);}finally{lock(false);}
 }
 function download(){const url=URL.createObjectURL(new Blob([costInvoiceCsv(selected)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='selected-cost-invoices.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <>
  <div className="tw-ac-setup-panel" style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',background:'#f4f8fb',marginTop:12,padding:'8px 10px'}}>
   <label className="tw-ac-check"><input style={costCheckboxStyle} type="checkbox" disabled={busy||loading||!rows.length} checked={!!rows.length&&selected.length===rows.length} ref={el=>{if(el)el.indeterminate=selected.length>0&&selected.length<rows.length;}} onChange={e=>toggle(rows.map(r=>r.id),e.target.checked)}/>Select all on this page</label>
   <strong>{selected.length} selected · {drafts.length} drafts</strong>
   <button className="tw-ac-button" disabled={busy||loading||!selected.length} onClick={()=>toggle(rows.map(r=>r.id),false)}>Clear selection</button>
   <button className="tw-ac-button" disabled={busy||loading||!selected.length} onClick={download}>Export selected (CSV)</button>
   {canManage&&<button className="tw-ac-button tw-ac-primary" disabled={busy||loading||!drafts.length} onClick={()=>void prepare()}>{busy?'Processing…':'Review & post selected drafts'}</button>}
   {canManage&&<select aria-label="Bulk supplier invoice follow-up" style={{width:'auto',maxWidth:'100%',minHeight:32,fontSize:12}} disabled={busy||loading||!selected.length} value={expectation===null?'':String(expectation)} onChange={e=>{setExpectation(e.target.value===''?null:e.target.value==='true');setReview(null);setConfirmed(false);setReason('');}}><option value="">Supplier invoice follow-up…</option><option value="true" disabled={!expectationTargets(selected,true).length}>Supplier will not issue an invoice ({expectationTargets(selected,true).length})</option><option value="false" disabled={!expectationTargets(selected,false).length}>Mark supplier invoice as expected ({expectationTargets(selected,false).length})</option></select>}
   <small style={{width:'100%',color:'#64748b'}}>1. Select costs → 2. Choose an action → 3. Review and apply. Selection applies to this page.</small>
  </div>
  {expectation!==null&&<section className="tw-ac-setup-panel" aria-label="Bulk supplier invoice follow-up" style={{padding:12,marginTop:8}}><h3 style={{fontSize:14,margin:'0 0 8px'}}>{expectation?'Supplier will not issue an invoice':'Mark supplier invoice as expected'}</h3><p>{expectationTargets(selected,expectation).length} eligible costs will be updated. Drafts, supplier invoices, reversed costs and costs already in this state are skipped. Amounts, payments and JVs are unaffected.</p><label style={{display:'grid',gap:4,maxWidth:640}}>Reason for all selected costs<input maxLength={500} disabled={busy||loading} value={reason} onChange={e=>setReason(e.target.value)}/></label><div style={{display:'flex',gap:8,marginTop:8}}><button className="tw-ac-button tw-ac-primary" disabled={busy||loading||reason.trim().length<3||!expectationTargets(selected,expectation).length} onClick={()=>void updateFollowUp()}>Apply to {expectationTargets(selected,expectation).length} costs</button><button className="tw-ac-button" disabled={busy} onClick={()=>{setExpectation(null);setReason('');}}>Cancel</button></div></section>}
  {notice&&<p role="status">{notice}</p>}
  {!!errors.length&&<div role="alert" className="tw-ac-error"><strong>Some invoices need attention</strong><ul>{errors.map((e,i)=><li key={e.id+i}>{formatDocumentNumberForDisplay(rows.find(r=>r.id===e.id)?.number??'Draft')} · {rows.find(r=>r.id===e.id)?.vendor_name}: {e.message}</li>)}</ul></div>}
  {review&&<section className="tw-ac-setup-panel" aria-label="Review selected drafts">
   <h3>Review {review.length} saved drafts before posting</h3><p>Approval creates the cost and vendor payable in Accounting. Already posted invoices are excluded.</p>
   <div className="tw-ac-journal-table-scroll"><table className="tw-ac-journal-table"><thead><tr><th>Vendor / campaign</th><th>Description / supporting reference</th><th>Cost / VAT</th><th>Accounting amounts</th></tr></thead><tbody>{review.map(({row:r,fx})=><tr key={r.id}><td>{r.vendor_name}<small>{r.campaign_name}</small></td><td>{r.description}<small>{r.supporting_reference}</small></td><td>{r.currency} {r.net} + {r.tax}<small>{r.supplier_number?'Supplier invoice: '+r.supplier_number:'Internal cost - supplier invoice pending'}</small></td><td>Rate {fx.rate}<small>Debit cost {fx.net} · Debit tax {fx.tax}</small><small>Credit payable {fx.total} {fx.base}</small></td></tr>)}</tbody></table></div>
   <label className="tw-ac-check"><input style={costCheckboxStyle} type="checkbox" checked={confirmed} disabled={busy||loading} onChange={e=>setConfirmed(e.target.checked)}/>I reviewed these saved costs, supporting references and tax treatment.</label>
   <button className="tw-ac-button tw-ac-primary" disabled={busy||loading||!confirmed||!review.length||!canManage} onClick={()=>void post()}>Approve & post {review.length} drafts</button>{' '}
   <button className="tw-ac-button" disabled={busy||loading} onClick={()=>{setReview(null);setConfirmed(false);}}>Cancel</button>
  </section>}
  <CostInvoiceGroups rows={rows} onReview={onReview} selection={{ids,disabled:busy||loading,toggle}}/>
 </>;
}
