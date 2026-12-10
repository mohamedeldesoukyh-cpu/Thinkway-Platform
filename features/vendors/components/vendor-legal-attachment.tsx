"use client";
import { useRef,useState } from 'react';
import { useRouter } from 'next/navigation';
import { notifyCreatorProfileChanged } from '@/features/vendors/profile-change';
import { toast } from 'sonner';
import { uploadInfluencerDocumentAction,getInfluencerDocumentDownloadUrlAction } from '@/features/vendors/actions';
import type { VendorDetail } from '@/types/database';
export function VendorLegalAttachment({vendor,type,label}:{vendor:{id:string;documents:Pick<VendorDetail['documents'][number],'id'|'file_name'|'document_type'>[]};type:VendorDetail['documents'][number]['document_type'];label:string}) {
 const input=useRef<HTMLInputElement>(null);const [busy,setBusy]=useState(false);const router=useRouter();
 const [uploaded,setUploaded]=useState<Array<{creatorId:string;id:string;file_name:string;document_type:typeof type}>>([]);
 const documents=[...vendor.documents,...uploaded.filter(d=>d.creatorId===vendor.id&&!vendor.documents.some(existing=>existing.id===d.id))].filter(d=>d.document_type===type);
 return <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
 <input ref={input} type="file" form="vendor-inline-upload" className="sr-only" aria-label={`Attach ${label}`} disabled={busy} onChange={async e=>{
   const file=e.target.files?.[0];if(!file)return;setBusy(true);
   try{const data=new FormData();data.set('influencer_id',vendor.id);data.set('document_type',type);data.set('file',file);
    const result=await uploadInfluencerDocumentAction({ok:false},data);if(!result.ok)throw new Error(result.message||'Upload failed');if(result.legalDocument)setUploaded(current=>[...current,{...result.legalDocument!,creatorId:vendor.id}]);toast.success('Document attached');notifyCreatorProfileChanged(vendor.id);router.refresh();
   }catch(error){toast.error(error instanceof Error?error.message:'Upload failed');}finally{setBusy(false);if(input.current)input.current.value='';}
 }}/>
 <button type="button" className="tw-b sm" disabled={busy} onClick={()=>input.current?.click()}>{busy?'Uploading…':`Attach ${label}`}</button>
 {documents.map(doc=><button type="button" className="max-w-full truncate text-primary underline" key={doc.id} title={doc.file_name} onClick={async()=>{
  try{const result=await getInfluencerDocumentDownloadUrlAction(doc.id,vendor.id);if(result.error)throw new Error(result.error);if(result.url)window.open(result.url,'_blank','noopener,noreferrer');}catch(error){toast.error(error instanceof Error?error.message:'Could not open document');}
 }}>{doc.file_name}</button>)}
 </div>;
}
