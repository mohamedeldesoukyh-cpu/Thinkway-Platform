import type {SupabaseClient} from '@supabase/supabase-js';

/** Called only after journal attachment access has been authorized. Never copies files. */
export async function loadSupplierInvoiceAttachment(db:SupabaseClient,journalId:string){
 const journal=await db.from('tw_accounting_journals').select('company_id,reversal_of,automatic_source,reference').eq('id',journalId).single();
 if(journal.error)throw Error(journal.error.message);
 const sourceJournal=journal.data.reversal_of||journalId;
 let bridge=await db.from('tw_accounting_media_postings').select('source_id').eq('company_id',journal.data.company_id).eq('source_type','supplier_invoice').eq('journal_id',sourceJournal).maybeSingle();
 if(bridge.error)throw Error(bridge.error.message);
 if(!bridge.data&&journal.data.automatic_source==='cost_adjustment'){
  const cost=await db.from('tw_accounting_cost_invoices').select('id').eq('company_id',journal.data.company_id).eq('number',journal.data.reference).maybeSingle();
  if(cost.error)throw Error(cost.error.message);
  if(cost.data){
   bridge=await db.from('tw_accounting_media_postings').select('source_id').eq('company_id',journal.data.company_id).eq('source_type','supplier_invoice').eq('cost_id',cost.data.id).maybeSingle();
   if(bridge.error)throw Error(bridge.error.message);
  }
 }
 if(!bridge.data)return null;
 const invoice=await db.from('creator_supplier_invoices').select('id,invoice_number,storage_path').eq('id',bridge.data.source_id).single();
 if(invoice.error)throw Error(invoice.error.message);
 if(!invoice.data.storage_path)return null;
 const signed=await db.storage.from('creator-invoices').createSignedUrl(invoice.data.storage_path,300);
 if(signed.error)throw Error('The supplier invoice attachment could not be opened.');
 return {id:invoice.data.id,label:`Supplier invoice ${invoice.data.invoice_number||''}`.trim(),url:signed.data.signedUrl};
}
