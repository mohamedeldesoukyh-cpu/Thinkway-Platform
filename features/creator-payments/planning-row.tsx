// Inherits its client boundary from the enclosing Media workspace.

import { useState } from 'react';
import { ChevronDown, Check, AlertTriangle } from 'lucide-react';
import { VendorIoInfluencerCell } from '@/features/io/components/vendor-io-influencer-cell';
import { VendorIoLink } from './vendor-io-link';
import { paymentAllocation } from './allocations';
import { calculatePayment, ioBadge, type PaymentDraft, type PaymentRow } from './model';
import { validateBank } from './aaib';
import { PaymentHistory } from './payment-history';
import { UpdatePaymentDetailsButton } from './update-payment-details-button';

export const paymentNumber = (value: number) => Number.isFinite(value) ? value.toLocaleString('en-US', {minimumFractionDigits:2,maximumFractionDigits:2}) : '—';
export function PaymentMoney({value,currency}:{value:number;currency:string}) {
  return <span className="m"><span className="cur">{currency}</span>{paymentNumber(value)}</span>;
}

export function PlanningRow({row,draft,dirty,selected,canWrite,allowPreparation,showCampaign,busy,onBank,onSelect,onSaved}:{
  row:PaymentRow;draft:PaymentDraft;dirty:boolean;selected:boolean;canWrite:boolean;allowPreparation:boolean;showCampaign:boolean;busy:boolean;
  onPatch:(row:PaymentRow,change:Partial<PaymentDraft>)=>void;onBank:(row:PaymentRow)=>void;onSelect:(id:string,checked:boolean)=>void;
  onSave:(id:string)=>void;onDiscard:(id:string)=>void;onSaved:(row?:PaymentRow)=>void|Promise<void>;
}) {
  const [open,setOpen]=useState(false);
  const allocation=paymentAllocation(row);
  const calculation=calculatePayment(row,draft);
  const missing=validateBank(row.bank).length>0;
  const approved=['approved','signed'].includes(row.ioStatus);
  const badge=ioBadge(row.ioStatus);
  const id=row.assignmentId;
  return <article className={`grp ${open?'open':''} ${dirty?'dirty':''} ${missing?'blocked':''} ${row.revisionPending?'cp-revision-pending':''}`} aria-label={`Payments for ${row.creator}`}>
    <div className="row">
      <span><input type="checkbox" aria-label={`Select ${row.creator} for payment actions`} checked={selected} disabled={!canWrite || busy} onChange={e=>onSelect(id,e.target.checked)}/></span>
      <div className="who"><VendorIoInfluencerCell creatorId={row.creatorId} name={row.creator} handle={row.username}/>{showCampaign&&<small>{row.campaign}</small>}</div>
      <div className="io"><VendorIoLink id={row.ioId} number={row.ioNumber}/><u>{row.creatorInvoice?.number?`Inv ${row.creatorInvoice.number}`:'No invoice'}</u><span className={`cp-io-state ${approved?'is-approved':''}`}>{badge.label}</span></div>
      <div className="st">{row.revisionPending&&<span className="chip chip--wrn">Pending cost revision</span>}
        {missing&&<button className="b b--sm b--wrn" onClick={()=>onBank(row)}><AlertTriangle size={13}/>Add bank details</button>}
        {!row.revisionPending&&<span className={`chip ${allocation.fullyPaid?'chip--ok':row.paid>0?'chip--vio':'chip--mut'}`}>{allocation.fullyPaid&&<Check size={12}/ >}{allocation.fullyPaid?'Fully paid':row.paid>0?'Part paid':'Unpaid'}</span>}
        {row.reserved>0&&<span className="chip chip--cya">Pending export</span>}
        {allocation.advance>0&&<span className="chip chip--wrn">Advance</span>}
      </div>
      <div className="num" data-l="Agreed incl. VAT"><PaymentMoney value={allocation.total} currency={row.currency}/><small>{row.vat>0?`incl. ${row.vat}% VAT`:'No VAT'}</small></div>
      <div className={`num ${row.paid>0?'num--paid':'num--zero'}`} data-l="Paid"><PaymentMoney value={row.revisionPending?(row.pendingPaid??0):row.paid} currency={row.currency}/>{row.revisionPending&&<small>Retained · excluded from balance</small>}</div>
      <div className={`num num--bal ${allocation.remaining>0?'num--rem':'num--paid'}`} data-l="Remaining"><PaymentMoney value={allocation.remaining} currency={row.currency}/>{allocation.remaining<0&&<small>Advance payment</small>}</div>
      <button className="disc" onClick={()=>setOpen(!open)} aria-expanded={open} aria-controls={`history-${id}`} aria-label={`${open?'Hide':'Show'} payment details for ${row.creator}`}><ChevronDown size={16}/></button>
    </div>
    <PaymentHistory row={row} canWrite={canWrite} onSaved={onSaved} allowAdd={allowPreparation} redesigned open={open} onOpenChange={setOpen} beforeActions={<>
      {allowPreparation&&row.paymentDetailsNeedUpdate&&<UpdatePaymentDetailsButton row={row} disabled={!canWrite||busy||dirty} onSaved={onSaved}/>}
      {row.paymentDetailsConfirmed&&<span className="text-xs text-muted-foreground">Payment details updated · Original IO unchanged</span>}
      <button className="b b--sm b--ghost" onClick={()=>onBank(row)}>{missing?'Complete bank details':row.bank.registered?'Bank details':'Confirm bank registration'}</button>
    </>}/>
  </article>;
}
