"use server";
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireRequestUser } from '@/lib/supabase/server';
import { INVOICE_ATTACHMENT_BUCKET, validateInvoiceAttachment, type InvoiceAttachment } from './invoice-attachment-model';

async function invoiceAccess(invoiceId: string, write = false) {
  z.string().uuid().parse(invoiceId);
  const { supabase } = await requireRequestUser();
  const db = supabase as SupabaseClient;
  const access = await db.rpc('can_access_invoice_support', { p_invoice: invoiceId, p_write: write });
  if (access.error || !access.data) throw new Error('Invoice attachment access is required.');
  return { db };
}
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : 'Could not update invoice attachment.' });
export async function listInvoiceAttachments(invoiceId: string) {
  try {
    const { db } = await invoiceAccess(invoiceId);
    const { data, error } = await db.from('invoice_tax_attachments').select('id,file_name,mime_type,byte_size').eq('invoice_id', invoiceId).is('removed_at', null).not('uploaded_at', 'is', null).order('created_at');
    if (error) throw new Error(error.message);
    const legacy = await db.from('tw_accounting_attachments').select('id,file_name,mime_type,byte_size,journal:tw_accounting_journals!inner(source_invoice_id)').eq('journal.source_invoice_id',invoiceId).is('removed_at',null).not('uploaded_at','is',null).order('created_at');
    if (legacy.error) throw Error(legacy.error.message);
    return { ok: true as const, proofs: [...(data ?? []), ...(legacy.data ?? []).map(file => ({id:file.id,file_name:file.file_name,mime_type:file.mime_type,byte_size:file.byte_size}))] as InvoiceAttachment[] };
  } catch (e) { return failure(e); }
}
export async function prepareInvoiceAttachment(invoiceId: string, file: { name: string; type: string; size: number }) {
  try {
    const input = z.object({ name: z.string(), type: z.string(), size: z.number().int() }).parse(file);
    const issue = validateInvoiceAttachment(input); if (issue) throw new Error(issue);
    const { db } = await invoiceAccess(invoiceId, true);

    const id = randomUUID();
    const extension = input.type === 'application/pdf' ? 'pdf' : input.type.split('/')[1];
    const storagePath = `${invoiceId}/${id}.${extension}`;
    const saved = await db.from('invoice_tax_attachments').insert({ id, invoice_id: invoiceId, file_name: input.name, mime_type: input.type, byte_size: input.size, storage_path: storagePath });
    if (saved.error) throw new Error(saved.error.message);
    const signed = await db.storage.from(INVOICE_ATTACHMENT_BUCKET).createSignedUploadUrl(storagePath);
    if (signed.error) {
      await db.from('invoice_tax_attachments').update({ removed_at: new Date().toISOString() }).eq('id', id);
      throw new Error(signed.error.message);
    }
    return { ok: true as const, id, url: signed.data.signedUrl };
  } catch (e) { return failure(e); }
}
export async function completeInvoiceAttachment(invoiceId: string, attachmentId: string) {
  try {
    z.string().uuid().parse(attachmentId);
    const { db } = await invoiceAccess(invoiceId, true);
    const { data: proof, error } = await db.from('invoice_tax_attachments').select('storage_path,byte_size,mime_type').eq('id', attachmentId).eq('invoice_id', invoiceId).is('removed_at', null).single();
    if (error || !proof) throw new Error('Upload is unavailable. Please retry.');
    const leaf = proof.storage_path.split('/').pop();
    const objects = await db.storage.from(INVOICE_ATTACHMENT_BUCKET).list(invoiceId, { search: leaf });
    const object = objects.data?.find(o => o.name === leaf);
    if (objects.error || !object || Number(object.metadata?.size) !== proof.byte_size || object.metadata?.mimetype !== proof.mime_type) throw new Error('The upload is incomplete. Please retry.');
    const saved = await db.from('invoice_tax_attachments').update({ uploaded_at: new Date().toISOString() }).eq('id', attachmentId).eq('invoice_id', invoiceId).is('removed_at', null);
    if (saved.error) throw new Error(saved.error.message);
    return { ok: true as const };
  } catch (e) { return failure(e); }
}
export async function viewInvoiceAttachment(invoiceId: string, attachmentId: string) {
  try {
    z.string().uuid().parse(attachmentId);
    const { db } = await invoiceAccess(invoiceId);
    const { data: proof, error } = await db.from('invoice_tax_attachments').select('storage_path').eq('id', attachmentId).eq('invoice_id', invoiceId).is('removed_at', null).not('uploaded_at', 'is', null).single();
    if (error || !proof) {
      const legacy = await db.from('tw_accounting_attachments').select('storage_path,journal:tw_accounting_journals!inner(source_invoice_id)').eq('id',attachmentId).eq('journal.source_invoice_id',invoiceId).is('removed_at',null).not('uploaded_at','is',null).maybeSingle();
      if (legacy.error || !legacy.data) throw new Error('This attachment is unavailable or has been removed.');
      const signed = await db.storage.from('tw-accounting-attachments').createSignedUrl(legacy.data.storage_path,60);
      if (signed.error) throw Error(signed.error.message);
      return {ok:true as const,url:signed.data.signedUrl};
    }
    const signed = await db.storage.from(INVOICE_ATTACHMENT_BUCKET).createSignedUrl(proof.storage_path, 60);
    if (signed.error) throw new Error(signed.error.message);
    return { ok: true as const, url: signed.data.signedUrl };
  } catch (e) { return failure(e); }
}
export async function removeInvoiceAttachment(invoiceId: string, attachmentId: string) {
  try {
    z.string().uuid().parse(attachmentId);
    const { db } = await invoiceAccess(invoiceId, true);
    // Resolve old JV uploads through the same invoice, retaining their audit trail.
    const existing = await db.from('invoice_tax_attachments').select('id').eq('id',attachmentId).eq('invoice_id',invoiceId).maybeSingle();
    if (existing.error) throw Error(existing.error.message);
    if (!existing.data) {
      const legacy = await db.from('tw_accounting_attachments').select('id,journal:tw_accounting_journals!inner(source_invoice_id)').eq('id',attachmentId).eq('journal.source_invoice_id',invoiceId).maybeSingle();
      if (legacy.error || !legacy.data) throw Error('This attachment is unavailable.');
      const removed = await db.from('tw_accounting_attachments').update({removed_at:new Date().toISOString()}).eq('id',legacy.data.id).select('id').single();
      if (removed.error) throw Error(removed.error.message);
      return {ok:true as const};
    }
    // Soft removal preserves the audit record and never changes invoice amounts.
    const result = await db.from('invoice_tax_attachments').update({ removed_at: new Date().toISOString() }).eq('id', attachmentId).eq('invoice_id', invoiceId);
    if (result.error) throw new Error(result.error.message);
    return { ok: true as const };
  } catch (e) { return failure(e); }
}

