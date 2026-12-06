import {RecordToolbar} from './record-toolbar';
import {formatDocumentNumberForDisplay} from "@/lib/documents/format-document-number";
import {TransactionStamp} from './transaction-stamp';
import { partyCode } from './party-code';
// Inherits AccountingConsole's client boundary.
import { mappedAccount } from './mapping-model';
import { useEffect,useState } from 'react';
import { Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle } from '@/components/ui/dialog';
import type { AccountingSetup } from './setup-types';
import { AuxiliaryFields } from './auxiliaries';
import { invoicePreview,localInvoicePreview,type InvoiceFx,type InvoiceSubmission } from './invoice-model';
export function InvoiceDesk({setup,onBusyChange}:{setup:AccountingSetup;onBusyChange:(busy:boolean)=>void}){
 const company=setup.company!;const [auxiliaries,setAuxiliaries]=useState<Record<string,string>>({});
 const [rows,setRows]=useState<InvoiceSubmission[]>([]),[count,setCount]=useState(0),[page,setPage]=useState(0),[epoch,setEpoch]=useState(0);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [selected,setSelected]=useState<InvoiceSubmission|null>(null),[date,setDate]=useState(''),[receivable,setReceivable]=useState('121001'),[revenue,setRevenue]=useState(''),[vat,setVat]=useState('231001'),[confirmed,setConfirmed]=useState(false);
 const [reviewDirty,setReviewDirty]=useState(false);
 const [fx,setFx]=useState<InvoiceFx|null>(null),[reason,setReason]=useState('');
 useEffect(()=>{if(!selected)return;const controller=new AbortController();
  void fetch('/api/accounting/invoices?company='+company.id+'&invoice='+selected.invoice_id+(selected.status==='submitted'?'&mode=posting-plan&receivable='+encodeURIComponent(receivable)+'&revenue='+encodeURIComponent(revenue)+'&vat='+encodeURIComponent(vat):'&mode=fx'),{cache:'no-store',signal:controller.signal}).then(async r=>{const value=await r.json();if(!r.ok)throw new Error(value.error);if(!controller.signal.aborted)setFx(value);}).catch(e=>{if(!controller.signal.aborted){setFx(null);setError(e.message);}});return()=>controller.abort();
 },[company.id,selected,receivable,revenue,vat]);
 useEffect(()=>{const controller=new AbortController();
  void fetch(`/api/accounting/invoices?company=${company.id}&page=${page}`,{cache:'no-store',signal:controller.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw new Error(data.error);if(!controller.signal.aborted){const lastPage=Math.max(0,Math.ceil(data.count/50)-1);if(page>lastPage){setPage(lastPage);return;}setRows(data.rows);setCount(data.count);}}).catch(e=>{if(!controller.signal.aborted){setRows([]);setError(e.message);}}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();
 },[company.id,page,epoch]);
 function refresh(){setLoading(true);setError('');setEpoch(n=>n+1);}
 function changePage(next:number){setLoading(true);setError('');setPage(next);}
 function review(row:InvoiceSubmission){setReviewDirty(false);setSelected(row);setReceivable(setup.accounts.find(a=>a.active&&a.clientId===row.client_id&&a.type==='Asset'&&a.normal==='Debit')?.code??mappedAccount(setup,'client_receivable','121001'));setAuxiliaries({});setVat(mappedAccount(setup,'output_vat','231001'));setReason('');setFx(null);setDate(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));setRevenue(mappedAccount(setup,'assignment_revenue','411001'));setConfirmed(false);setError('');setNotice('');}
 const invoiceIndex=selected?rows.findIndex(r=>r.invoice_id===selected.invoice_id):-1;
 const invoicePosition=invoiceIndex<0?-1:page*50+invoiceIndex;
 async function navigateInvoice(target:number){
  if(busy||loading||target<0||target>=count)return;
  if(reviewDirty&&!window.confirm('Discard unsaved invoice review changes?'))return;
  setBusy(true);onBusyChange(true);setError('');
  try{const targetPage=Math.floor(target/50);let records=rows;
   if(targetPage!==page){const response=await fetch('/api/accounting/invoices?'+new URLSearchParams({company:company.id,page:String(targetPage)}),{cache:'no-store'});const data=await response.json();if(!response.ok)throw Error(data.error??'Could not load invoices');records=data.rows;const next=records[target%50];if(!next)throw Error('Invoice register changed. Refresh and try again.');setRows(records);setCount(data.count);setPage(targetPage);}
   const next=records[target%50];if(!next)throw Error('Invoice register changed. Refresh and try again.');review(next);
  }catch(e){setError(e instanceof Error?e.message:'Could not load invoice');}finally{setBusy(false);onBusyChange(false);}
 }
 async function write(operation:'post'|'withdraw'|'unpost'){
  if(!selected)return;setBusy(true);onBusyChange(true);setError('');
  try{const value=operation==='post'?{auxiliaries,expectedPlan:fx?.plan,invoice:selected.invoice_id,company:company.id,version:selected.version,date,receivable,revenue,vat:vat||null,rate:fx?.rate}:{invoice:selected.invoice_id,company:company.id,version:selected.version,reason};
   const r=await fetch('/api/accounting/invoices',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation,value})});const data=await r.json();if(!r.ok)throw new Error(data.error);
   setSelected(null);refresh();setNotice(operation==='unpost'?'Journal is Pending and excluded from balances. Correct the invoice in Media, submit it again, then repost using the same voucher number.':operation==='post'?'Invoice posted. Its voucher is available in Journal vouchers, General ledger and Trial balance.':'Submission withdrawn. It can be reviewed and submitted again from Media.');
  }catch(e){setError(e instanceof Error?e.message:'Could not complete request');}finally{setBusy(false);onBusyChange(false);}
 }
 const accounts=setup.accounts.filter(a=>a.active);
 let preview:ReturnType<typeof invoicePreview>=[];let previewError='';try{if(selected)preview=invoicePreview(selected.source,receivable,revenue,vat);}catch(e){previewError=e instanceof Error?e.message:'Invalid totals';}
 let localPreview:ReturnType<typeof invoicePreview>=[];try{if(selected&&fx)localPreview=localInvoicePreview(selected.source,fx.rate,receivable,revenue,vat);}catch(e){previewError=e instanceof Error?e.message:'Invalid conversion';}
 if(fx?.plan){preview=fx.plan.lines.map(l=>({account:l.account,debit:l.foreignDebit,credit:l.foreignCredit}));localPreview=fx.plan.lines.map(l=>({account:l.account,debit:l.debit,credit:l.credit}));}
 const options=(kind:'receivable'|'revenue'|'vat')=>accounts.filter(a=>kind==='receivable'?a.kind==='Control'&&a.subledger==='Customer'&&a.type==='Asset'&&a.normal==='Debit'&&(!a.clientId||a.clientId===selected?.client_id):(kind==='revenue'?a.kind==='Posting'&&a.type==='Revenue':a.kind==='Control'&&a.subledger==='Customer'&&a.type==='Liability')&&a.normal==='Credit').map(a=><option key={a.code} value={a.code}>{a.code} · {a.name}</option>);
 return <section className="tw-ac-setup-panel"><div className="tw-ac-panel-heading"><div><h2>Platform invoice posting</h2><p>Invoices are created in TW Media. Review their accounts here before posting.</p></div><button className="tw-ac-button" disabled={busy||loading} onClick={refresh}>Refresh invoices</button></div>
 {notice&&<p role="status" className="tw-ac-success">{notice}</p>}{error&&!selected&&<p role="alert" className="tw-ac-error">{error}</p>}
 <div className="tw-ac-journal-table-scroll"><table className="tw-ac-journal-table"><thead><tr><th>Invoice</th><th>Customer code / name</th><th>Invoice date</th><th>Total</th><th>Accounting status</th><th>Voucher</th><th>Review</th></tr></thead><tbody>{rows.map(row=><tr key={row.invoice_id}><td>{formatDocumentNumberForDisplay(row.source.number)}</td><td>{partyCode(row.client_code)}<small>{row.client_name}</small></td><td>{row.source.date}</td><td>{row.source.total} {row.source.currency}</td><td>{row.reversal?'Reversed':row.status==='posted'?'Posted':row.status==='pending'?'Pending correction':'Awaiting posting'}</td><td>{formatDocumentNumberForDisplay(row.voucher)??'—'}{row.reversal&&<small>Reversal: {formatDocumentNumberForDisplay(row.reversal)}</small>}</td><td><button className="tw-ac-button" onClick={()=>review(row)}>Review invoice</button></td></tr>)}</tbody></table></div>
 {loading?<p role="status">Loading invoice submissions…</p>:!rows.length&&<p>No submitted invoices. Open an issued invoice in TW Media and choose Submit to Accounting.</p>}
 <div className="tw-ac-form-actions"><span>{count} submissions</span><button className="tw-ac-button" disabled={busy||!page||loading} onClick={()=>changePage(page-1)}>Previous</button><button className="tw-ac-button" disabled={busy||(page+1)*50>=count||loading} onClick={()=>changePage(page+1)}>Next</button></div>
 <Dialog open={!!selected} onOpenChange={open=>{if(!open&&!busy)setSelected(null);}}><DialogContent className="tw-accounting tw-ac-edit-dialog" style={{minHeight:0}} onChangeCapture={()=>setReviewDirty(true)}><DialogHeader><DialogTitle>Review invoice {formatDocumentNumberForDisplay(selected?.source.number)}</DialogTitle><DialogDescription>{partyCode(selected?.client_code)} · {selected?.client_name} · {company.name}</DialogDescription></DialogHeader>{selected&&<>
 <RecordToolbar label="Client invoice record actions" position={invoicePosition>=0?String(invoicePosition+1)+' / '+count:undefined} actions={[
 {id:'first',label:'First',hint:'Open first client invoice',disabled:busy||loading||invoicePosition<=0,run:()=>void navigateInvoice(0)},
 {id:'previous',label:'Previous',hint:'Open previous client invoice',disabled:busy||loading||invoicePosition<=0,run:()=>void navigateInvoice(invoicePosition-1)},
 {id:'next',label:'Next',hint:'Open next client invoice',disabled:busy||loading||invoicePosition<0||invoicePosition>=count-1,run:()=>void navigateInvoice(invoicePosition+1)},
 {id:'last',label:'Last',hint:'Open last client invoice',disabled:busy||loading||invoicePosition<0||invoicePosition>=count-1,run:()=>void navigateInvoice(count-1)}]}/>

 <p>Invoice date: {selected.source.date}. Amount: {selected.source.total} {selected.source.currency}. Receipt balances are handled separately.</p>
 {fx&&<p>1 {fx.currency} = {fx.rate} {fx.base} · Rate effective on {fx.date}{selected.status==='submitted'?' · System rate for this posting':' · Saved posting rate'}</p>}
 {selected.status==='pending'?<p>Voucher {formatDocumentNumberForDisplay(selected.voucher)} is Pending and excluded from balances. In TW Media, un-generate this invoice, correct its campaign lines, regenerate, then submit it again. Reposting rebuilds the same voucher; automatic journal lines cannot be edited here.</p>:selected.status==='posted'?<><p>This invoice is {selected.reversal?'reversed':'posted'} as {formatDocumentNumberForDisplay(selected.voucher)}. Automatic journal lines are read-only. Unpost to correct the invoice, or reverse the voucher from Journal vouchers.{selected.reversal&&` Reversal: ${formatDocumentNumberForDisplay(selected.reversal)}.`}</p>{!selected.reversal&&setup.access.manage&&<form onSubmit={e=>{e.preventDefault();void write('unpost');}}><fieldset disabled={busy} className="tw-ac-form-grid"><label className="tw-ac-span">Unposting reason<input aria-label="Unposting reason" required minLength={3} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label><p>The journal will be Pending and removed from posted balances. Its number and audit history will be retained.</p><button className="tw-ac-button" disabled={reason.trim().length<3}>Unpost invoice</button></fieldset></form>}</>:<form onSubmit={e=>{e.preventDefault();void write('post');}}><fieldset disabled={busy||!setup.access.manage} className="tw-ac-form-grid">
 <label>Journal date<input type="date" readOnly value={date}/></label><label>Activation date<input type="date" readOnly value={selected.source.date}/></label>
 <label>Customer receivable<select required value={receivable} onChange={e=>{setReceivable(e.target.value);setFx(null);setConfirmed(false);}}><option value="">Select account</option>{options('receivable')}</select></label>
 <label className="tw-ac-span">Revenue account<select required value={revenue} onChange={e=>{setRevenue(e.target.value);setFx(null);setConfirmed(false);}}><option value="">Choose the invoice revenue account</option>{options('revenue')}</select></label>
 {Number(selected.source.vat)>0&&<label className="tw-ac-span">Output VAT account<select required value={vat} onChange={e=>{setVat(e.target.value);setFx(null);setConfirmed(false);}}><option value="">Select account</option>{options('vat')}</select></label>}
 <div className="tw-ac-span tw-ac-journal-table-scroll"><table className="tw-ac-journal-table"><thead><tr><th>Account</th><th>Debit ({selected.source.currency})</th><th>Credit ({selected.source.currency})</th><th>Debit ({company.base_currency})</th><th>Credit ({company.base_currency})</th></tr></thead><tbody>{preview.map((line,i)=><tr key={i}><td>{line.account} · {accounts.find(a=>a.code===line.account)?.name??'Select account'}<small>{fx?.plan?.lines[i]?.description}</small>{fx?.plan?.lines[i]?.auxiliaryName&&<small>Auxiliary: {fx.plan.lines[i].auxiliaryName}</small>}{i===0&&<small>{partyCode(selected.client_code)} · {selected.client_name}</small>}</td><td>{line.debit}</td><td>{line.credit}</td><td>{localPreview[i]?.debit??'—'}</td><td>{localPreview[i]?.credit??'—'}</td></tr>)}</tbody></table></div>
 <AuxiliaryFields company={company.id} accounts={setup.accounts} codes={fx?.plan?.lines.filter(l=>!l.auxiliaryId).map(l=>l.account)??[revenue,vat]} value={auxiliaries} onChange={value=>{setAuxiliaries(value);setConfirmed(false);}}/>
 <p className="tw-ac-span">Revenue, UR Revenue and AF follow System Mapping. Component rounding preserves the invoice net total; VAT is posted separately.</p>
 <label className="tw-ac-check tw-ac-span"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I reviewed the company, date, accounts, exchange rate and both currency amounts.</label>
 <div className="tw-ac-form-actions"><button type="button" className="tw-ac-button" onClick={()=>void write('withdraw')}>Withdraw submission</button><button className="tw-ac-button tw-ac-primary" disabled={!confirmed||!!previewError||!fx?.plan}>{busy?'Posting…':'Post invoice'}</button></div>
 </fieldset></form>}{previewError&&<p role="alert" className="tw-ac-error">{previewError}</p>}{error&&<p role="alert" className="tw-ac-error">{error}</p>}</>}</DialogContent></Dialog>
 <TransactionStamp company={company.id} journal={selected?.journal_id} version={selected?.version}/></section>;
}
