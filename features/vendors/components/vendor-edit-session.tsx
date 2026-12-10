"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { CREATOR_PROFILE_CHANGED, notifyCreatorProfileChanged } from '@/features/vendors/profile-change';
import { toast } from 'sonner';
import { useWorkspaceUndo } from '@/lib/productivity/workspace-undo';
import { updateVendorOverviewAction, updateVendorLegalAction, updateVendorCommercialCrmAction, updateVendorFinanceAction, updateVendorBankDetailsAction, savePlatformAccountsAction } from '@/features/vendors/actions';

const actions = {
  'vendor-overview-form': updateVendorOverviewAction,
  'vendor-legal-form': updateVendorLegalAction,
  'vendor-commercial-form': updateVendorCommercialCrmAction,
  'vendor-finance-form': updateVendorFinanceAction,
  'vendor-bank-details-form': updateVendorBankDetailsAction,
  'platform-accounts-form': savePlatformAccountsAction,
};

const formTabs: Record<string, string> = {
  'vendor-overview-form': 'overview', 'vendor-legal-form': 'contracts',
  'vendor-commercial-form': 'commercial', 'vendor-finance-form': 'billing',
  'vendor-bank-details-form': 'billing', 'platform-accounts-form': 'platforms',
};
type Section = { dirty: boolean; save: () => Promise<boolean>; discard?:()=>void };
type Session = { managedDraft: boolean | null; setManagedDraft: (value:boolean)=>void; editing: boolean; saving: boolean; start: () => void; discard: () => void; save: () => Promise<void>; register: (key:string, section:Section) => () => void };
const Context = createContext<Session|null>(null);
export const useVendorEditSession = () => useContext(Context);

function serialize(form:HTMLFormElement) {
  return JSON.stringify([...new FormData(form)].filter(([,v])=>typeof v==='string'));
}

export function VendorEditSession({children,revision,creatorId}:{children:ReactNode;revision?:string;creatorId?:string}) {
  const router=useRouter(); const history=useWorkspaceUndo();
  const [managedDraft,setManagedDraft]=useState<boolean|null>(null);
  const [editing,setEditing]=useState(false); const [saving,setSaving]=useState(false); const [version,setVersion]=useState(0);
  const root=useRef<HTMLDivElement>(null); const baseline=useRef(new Map<string,string>()); const sections=useRef(new Map<string,Section>()); const busy=useRef(false);
  const inputValues=useRef(new WeakMap<HTMLInputElement|HTMLTextAreaElement,string>());
  const [validationError, setValidationError] = useState<{ field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement; message: string } | null>(null);
  const focusInvalid = (field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) => {
    const tab = formTabs[field.form?.id ?? ''];
    root.current?.querySelector<HTMLButtonElement>(`[data-vendor-tab="${tab}"]`)?.click();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      field.scrollIntoView({ block: 'center' });
      field.focus({ preventScroll: true });
      field.reportValidity();
    }));
  };
  useEffect(() => {
    if (!validationError) return;
    const { field } = validationError;
    field.setAttribute('aria-invalid', 'true');
    const clear = () => { if (field.validity.valid) setValidationError(null); };
    field.addEventListener('input', clear); field.addEventListener('change', clear);
    return () => { field.removeAttribute('aria-invalid'); field.removeEventListener('input', clear); field.removeEventListener('change', clear); };
  }, [validationError]);
  useEffect(() => {
    const refresh = (id?:string) => { if (id===creatorId && !editing && !busy.current) router.refresh(); };
    const local = (event:Event) => refresh((event as CustomEvent).detail?.creatorId);
    let channel:BroadcastChannel|null=null;
    try { channel=new BroadcastChannel(CREATOR_PROFILE_CHANGED); channel.onmessage=event=>refresh(event.data?.creatorId); } catch { /* Same-tab listener remains available. */ }
    window.addEventListener(CREATOR_PROFILE_CHANGED,local);
    return ()=>{window.removeEventListener(CREATOR_PROFILE_CHANGED,local);channel?.close();};
  },[creatorId,editing,router]);
  const register=(key:string,section:Section)=>{sections.current.set(key,section);return ()=>{sections.current.delete(key);};};
  function discard(){if(busy.current)return;setManagedDraft(null);setValidationError(null);for(const section of sections.current.values())section.discard?.();history?.clear();setEditing(false);setVersion(v=>v+1);baseline.current.clear();}
  function start(){setValidationError(null);history?.clear();setEditing(true);}
  // Capture enabled form values before the browser allows the first edit.
  useLayoutEffect(() => {
    if (!editing) return;
    for (const id of Object.keys(actions)) {
      const form = root.current?.querySelector<HTMLFormElement>(`#${id}`);
      if (form) baseline.current.set(id, serialize(form));
    }
  }, [editing]);
  async function save(){
    if(!editing||busy.current)return;
    const changed=Object.entries(actions).flatMap(([id,action])=>{const form=root.current?.querySelector<HTMLFormElement>(`#${id}`);return form&&serialize(form)!==baseline.current.get(id)?[{id,form,action,data:new FormData(form)}]:[];});
    for (const item of changed) {
      if (item.form.checkValidity()) continue;
      const field = item.form.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input:invalid, select:invalid, textarea:invalid');
      if (field) {
        const label = field.labels?.[0]?.textContent?.trim() || field.getAttribute('aria-label') || field.name || 'Field';
        const message = `${label}: ${field.validationMessage}`;
        setValidationError({ field, message }); focusInvalid(field); toast.error(message);
      }
      return;
    }
    setValidationError(null);
    const extraSections=[...sections.current.values()];
    busy.current=true;setSaving(true);
    try {
      for(const item of changed){const result=await item.action({ok:false},item.data);if(!result.ok)throw new Error(result.message||'Could not save creator details.');baseline.current.set(item.id,JSON.stringify([...item.data].filter(([,v])=>typeof v==='string')));}
      for(const section of extraSections){if(section.dirty&&!await section.save())throw new Error('Some payment details could not be saved. Your remaining edits are still open.');}
      if (creatorId) notifyCreatorProfileChanged(creatorId);
      toast.success('All creator changes saved');history?.clear();setEditing(false);router.refresh();
    }catch(error){toast.error(error instanceof Error?error.message:'Save failed. Your edits are still open.');}
    finally{busy.current=false;setSaving(false);}
  }
  const [visibleRevision,setVisibleRevision]=useState(revision);
  if(!editing&&!saving&&visibleRevision!==revision){setVisibleRevision(revision);setManagedDraft(null);}
  useEffect(()=>{
    if(!editing||!root.current)return;
    const captureNewForms=()=>{for(const id of Object.keys(actions)){const form=root.current?.querySelector<HTMLFormElement>('#'+id);if(form&&!baseline.current.has(id))baseline.current.set(id,serialize(form));}};
    const observer=new MutationObserver(captureNewForms);observer.observe(root.current,{subtree:true,childList:true});return()=>observer.disconnect();
  },[editing]);
  useEffect(()=>{const onKey=(event:KeyboardEvent)=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();event.stopImmediatePropagation();void save();}};window.addEventListener('keydown',onKey,true);return()=>window.removeEventListener('keydown',onKey,true);});
  return <Context.Provider value={{managedDraft,setManagedDraft,editing,saving,start,discard,save,register}}><div ref={root} key={`${version}:${visibleRevision??""}`} className="flex min-h-0 flex-1 flex-col" data-vendor-editing={editing} onFocusCapture={event=>{const field=event.target;if(field instanceof HTMLInputElement||field instanceof HTMLTextAreaElement)inputValues.current.set(field,field.value);}} onInputCapture={event=>{
    const field=event.target;if(!editing||!(field instanceof HTMLInputElement||field instanceof HTMLTextAreaElement)||!field.name||['hidden','checkbox','radio'].includes(field.type)||['trade_license','national_id_number','base_rate','preferred_currency','negotiation_notes','commercial_notes'].includes(field.name))return;
    if (['legal_name','email'].includes(field.name) || field.name.startsWith('agency_')) {
      root.current?.querySelectorAll<HTMLInputElement>('input[name="'+field.name+'"]').forEach(peer=>{if(peer!==field)peer.value=field.value;});
    }
    const before=inputValues.current.get(field)??field.defaultValue;const after=field.value;inputValues.current.set(field,after);if(before===after)return;
    const apply=(value:string)=>{field.value=value;inputValues.current.set(field,value);if(['legal_name','email'].includes(field.name)||field.name.startsWith('agency_'))root.current?.querySelectorAll<HTMLInputElement>('input[name="'+field.name+'"]').forEach(peer=>{peer.value=value;inputValues.current.set(peer,value);});};
    history?.record({owner:field.form?.id+':'+field.name,label:field.name,undo:()=>apply(before),redo:()=>apply(after),available:()=>field.isConnected&&!field.disabled});
  }} onSubmitCapture={event=>{if(event.target instanceof HTMLFormElement&&event.target.id in actions){event.preventDefault();event.stopPropagation();void save();}}}>{validationError && editing ? <div role="alert" className="flex items-center gap-2 border border-red-200 bg-red-50 p-2 text-sm text-red-700"><span>{validationError.message}</span><button type="button" className="underline" onClick={() => focusInvalid(validationError.field)}>Go to field</button></div> : null}{children}</div></Context.Provider>;
}
