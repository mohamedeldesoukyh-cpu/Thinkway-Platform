"use client";
import {useState,useTransition} from 'react';
import {notifyInvoiceChanged} from '@/features/billing/invoice-change';
import {useRouter} from 'next/navigation';
import {Paperclip,ChevronDown,Check,Loader2} from 'lucide-react';
import {toast} from 'sonner';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {saveCreatorPaymentInvoice} from './actions';
import {money,type PaymentRow} from './model';

export function InvoiceVatEditor({row,canWrite,onSaved}:{row:PaymentRow;canWrite:boolean;onSaved:(row?:PaymentRow)=>void|Promise<void>}){
 const router=useRouter();
 const [open,setOpen]=useState(false),[expanded,setExpanded]=useState(false),[vat,setVat]=useState(row.vat===14),[pending,start]=useTransition(),[error,setError]=useState(''),[fileName,setFileName]=useState('');
 const invoice=row.creatorInvoice;
 const recorded=!!invoice?.number&&!!invoice?.date;
 const format=(n:number)=>`${row.currency} ${n.toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
 const tax=money(row.fee*(vat?0.14:0));
 const inputClass='mt-1 block w-full rounded border p-2';
 return <><button type="button" className="cp-button" style={{display:'inline-flex',alignItems:'center',gap:8,height:'auto',minHeight:38,padding:'6px 10px',border:'1px solid',borderColor:recorded?'#a7d9c4':'#e9d5ab',background:recorded?'#edf9f2':'#fff8eb',color:recorded?'#166348':'#805314',textAlign:'left'}} disabled={!canWrite} onClick={()=>{setVat(row.vat===14);setExpanded(false);setError('');setFileName('');setOpen(true);}}>
 <Paperclip size={15} aria-hidden="true"/><span><strong>{recorded?`Invoice ${invoice.number}`:'Invoice not added'}</strong><span style={{display:'block',fontSize:11}}>{recorded?(invoice.hasAttachment?'Saved · Invoice attached':'Saved · No attachment'):'Add invoice & VAT'}</span></span>{recorded&&<Check size={14} aria-hidden="true"/>}</button>
 <Dialog open={open} onOpenChange={value=>{if(!pending)setOpen(value);}}><DialogContent className="thinkway-creator-payments" style={{width:'calc(100vw - 32px)',maxWidth:expanded?840:576,maxHeight:'90dvh',overflowY:'auto',padding:16,gap:12,borderRadius:16}}><DialogTitle style={{paddingRight:32,fontSize:14}}>Creator invoice & VAT · {row.creator}</DialogTitle><DialogDescription>Save invoice details and the supporting file together for this assignment.</DialogDescription>
 <form aria-busy={pending} onSubmit={e=>{e.preventDefault();setError('');const f=new FormData(e.currentTarget);start(async()=>{try{const r=await saveCreatorPaymentInvoice({assignmentId:row.assignmentId,number:String(f.get('number')||''),date:String(f.get('date')||''),country:String(f.get('country')||''),vat,revision:invoice?.revision??0,expectedVat:row.vat,overrideReason:String(f.get('overrideReason')||'')},expanded?f:undefined);if(!r.ok){setError(r.message);return;}notifyInvoiceChanged();setOpen(false);toast.success('Invoice saved. Details and attachment are linked for posting.');router.refresh();await onSaved(row);}catch{setError('Could not complete the save. Check the saved invoice before retrying.');}});}}>
 <fieldset disabled={pending} className="min-w-0"><div className="grid gap-3 sm:grid-cols-2 text-xs"><label>Invoice number<input name="number" className={inputClass} maxLength={100} required={!!fileName} defaultValue={invoice?.number??''}/></label><label>Invoice date<input name="date" type="date" className={inputClass} required={!!fileName} defaultValue={invoice?.date??''}/></label><label>VAT<select aria-label="Creator invoice VAT" className={inputClass} value={vat?'yes':'no'} onChange={e=>setVat(e.target.value==='yes')}><option value="no">No · 0%</option><option value="yes">Yes · 14%</option></select></label><label>Tax country code <small>Required</small><input name="country" className={inputClass} maxLength={2} required defaultValue={invoice?.country||row.creatorCountry||''} placeholder="EG"/></label></div>
 {row.vat!==0&&row.vat!==14&&<p className="mt-3 text-amber-700">Current VAT is {row.vat}%. Saving replaces it with {vat?14:0}%.</p>}
 <div className="my-4 grid grid-cols-3 gap-3 text-left text-xs"><div>Cost<strong className="block">{format(row.fee)}</strong></div><div>VAT {vat?'14%':'0%'}<strong className="block">{format(tax)}</strong></div><div>Total cost<strong className="block">{format(money(row.fee+tax))}</strong></div></div>
 <p className="mb-3 text-xs">Payments stay unchanged. An invoice number and date confirm this invoice for VAT reporting; VAT without an invoice remains an estimate.</p>
 <button type="button" className="cp-button" style={{display:"inline-flex",alignItems:"center",gap:6}} aria-expanded={expanded} aria-controls={`invoice-details-${row.assignmentId}`} onClick={()=>setExpanded(true)}><Paperclip size={14} aria-hidden="true"/> Full invoice details and attachment <ChevronDown size={14} aria-hidden="true"/></button>
 {expanded&&<section id={`invoice-details-${row.assignmentId}`} className="my-4 rounded border p-3"><h3 className="mb-3 font-semibold text-xs">Supplier details</h3><div className="grid gap-3 sm:grid-cols-2 text-xs">
 <label>Supplier / legal name <small>Required</small><input name="supplier_name" className={inputClass} required maxLength={200} defaultValue={invoice?.supplierName||row.creatorLegalName||''}/></label>
 <label>Tax registration number <small>Optional</small><input name="tax_registration_number" className={inputClass} maxLength={100} defaultValue={invoice?.taxRegistration??''}/></label>
 <label>Supplier address <small>Optional</small><input name="supplier_address" className={inputClass} maxLength={1000} defaultValue={invoice?.supplierAddress??''}/></label>
 <label>Due date <small>Optional</small><input type="date" name="due_date" className={inputClass} defaultValue={invoice?.dueDate??''}/></label>
 <label>Services / invoice description <small>Optional</small><textarea name="description" className={inputClass} maxLength={2000} defaultValue={invoice?.description??''}/></label>
 <label>Notes <small>Optional</small><textarea name="notes" className={inputClass} maxLength={2000} defaultValue={invoice?.notes??''}/></label>
 </div><div className="mt-3 rounded border p-3" style={{background:'#f5f8fc'}}><label className="block text-xs"><span className="flex items-center gap-2 font-semibold"><Paperclip size={15} aria-hidden="true"/>Invoice attachment <small>Optional</small></span><input className="mt-2 block w-full text-xs" name="file" type="file" accept="application/pdf,image/jpeg,image/png" onChange={e=>{setFileName(e.target.files?.[0]?.name??'');setError('');}}/></label><p role="status" className="mt-2 text-xs">{fileName?`Selected: ${fileName} · Uploads when you save.`:invoice?.hasAttachment?'Invoice attached. Selecting a new file replaces the linked attachment.':'PDF, JPG or PNG · up to 4 MB. The saved file also appears in the posted JV.'}</p></div></section>}
 <label className="my-3 block text-xs">Finance correction reason {row.vat!==(vat?14:0)?<small>Required</small>:<small>For amount corrections only</small>}<textarea name="overrideReason" required={row.vat!==(vat?14:0)} minLength={5} maxLength={1000} className={inputClass} placeholder="Explain the VAT correction"/></label>
 </fieldset>
 {error&&<p role="alert" className="my-3 text-xs text-red-700">{error}</p>}
 <div className="mt-4 flex gap-2" style={{position:"sticky",bottom:-16,padding:"12px 0",background:"var(--popover, white)",borderTop:"1px solid var(--border, #d8e0ee)"}}><button className="cp-button primary" disabled={pending}>{pending?<><Loader2 size={14} className="animate-spin"/> Saving invoice…</>:'Save invoice & VAT'}</button><button type="button" className="cp-button" disabled={pending} onClick={()=>setOpen(false)}>Cancel</button></div>
 </form></DialogContent></Dialog></>;
}
