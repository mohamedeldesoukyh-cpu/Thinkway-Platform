"use client";
import { useVendorEditSession } from './vendor-edit-session';
import { useVendorUndoState } from "@/features/vendors/components/vendor-undo-state";
import { hasCreatorManagementAgency } from '@/lib/vendors/creator-registration';
import { useId, useEffect } from 'react';
import { VendorLegalAttachment } from './vendor-legal-attachment';
import { Input } from '@/components/ui/input';
import { VendorFormField,VendorFormGrid,VENDOR_FORM_INPUT_CLASS } from './vendor-form-ui';
import type { VendorDetail } from '@/types/database';
export function VendorAgencyCard({vendor,disabled=false,onManagedChange}:{vendor:VendorDetail;disabled?:boolean;onManagedChange?:(enabled:boolean)=>void}) {
 const fieldsetId=useId();
 const editSession=useVendorEditSession();
 const meta=vendor.metadata??{};
 const [localEnabled,setLocalEnabled]=useVendorUndoState(hasCreatorManagementAgency(vendor));
 const enabled=editSession?.managedDraft??localEnabled;
 const setEnabled=(value:boolean)=>{setLocalEnabled(value);editSession?.setManagedDraft(value);};
 useEffect(()=>{onManagedChange?.(enabled);},[enabled,onManagedChange]);
 const value=(key:string)=>typeof meta[key]==='string'?meta[key] as string:'';
 return <div className="border-t border-border pt-4">
   <input type="hidden" name="has_management_agency" value={String(enabled)}/>
   <label className="mb-4 flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={enabled} disabled={disabled} onChange={e=>{setEnabled(e.target.checked);}} aria-controls={fieldsetId}/>Represented by a management agency</label>
   <fieldset id={fieldsetId} disabled={disabled||!enabled} hidden={!enabled} className="min-w-0 disabled:opacity-50">
     <legend className="sr-only">Management agency details</legend>
     <VendorFormGrid className="lg:grid-cols-3">
       {([['agency_name','Agency legal name'],['agency_contact_name','Contact name'],['agency_email','Email'],['agency_phone','Phone'],['agency_registration_number','Trade license / CR'],['agency_license_expiry','Company license expiry'],['agency_tax_number','Tax ID'],['agency_vat_number','VAT number'],['agency_address','Registered address']] as const).map(([key,label])=><VendorFormField key={key} label={label} htmlFor={`${fieldsetId}-${key}`}><Input id={`${fieldsetId}-${key}`} name={key} className={VENDOR_FORM_INPUT_CLASS} type={key==='agency_email'?'email':key==='agency_license_expiry'?'date':'text'} maxLength={key==='agency_address'?500:key==='agency_phone'?80:key.endsWith('_number')?100:200} defaultValue={key==='agency_contact_name'?(value(key)||vendor.management_agency||''):value(key)}/></VendorFormField>)}
     </VendorFormGrid>
     <div className="mt-4 grid gap-3"><VendorLegalAttachment vendor={vendor} type="agency_trade_license" label="representative CR"/><VendorLegalAttachment vendor={vendor} type="agency_vat_certificate" label="representative VAT certificate"/><VendorLegalAttachment vendor={vendor} type="agency_tax_card" label="representative tax card"/></div>
   </fieldset>
 </div>;
}
