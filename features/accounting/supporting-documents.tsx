'use client';
import { useEffect, useState } from 'react';
import { listAccountingAttachments, viewAccountingAttachment } from './attachment-actions';
import { viewInvoiceAttachment } from '../finance/invoices/invoice-attachment-actions';
import { AccountingAttachments } from './attachments';
type Loaded = Extract<Awaited<ReturnType<typeof listAccountingAttachments>>, { ok: true }>;
export function SupportingDocuments({ journalId, canWrite }: { journalId: string; canWrite: boolean }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const load = () => { void listAccountingAttachments(journalId).then(result => { if (!active) return; if (result.ok) { setData(result); setError(''); } else setError(result.message); }); };
    load(); window.addEventListener('focus', load); window.addEventListener('invoice-attachments-changed', load);
    return () => { active = false; window.removeEventListener('focus', load); window.removeEventListener('invoice-attachments-changed', load); };
  }, [journalId]);
  async function view(id: string, tax: boolean) {
    const tab = window.open('about:blank', '_blank'); if (tab) tab.opener = null;
    try {
      if (!tab) throw Error('Allow pop-ups to open the supporting document.');
      const result = tax && data?.invoiceId ? await viewInvoiceAttachment(data.invoiceId, id) : await viewAccountingAttachment(journalId, id);
      if (!result.ok) throw Error(result.message); tab.location.replace(result.url);
    } catch (e) { tab?.close(); setError(e instanceof Error ? e.message : 'Could not open document'); }
  }
  return <div className="tw-ac-form-actions" aria-label="Supporting reference documents" style={{ marginTop: 8, flexWrap: 'wrap' }}>
    <strong>Supporting documents</strong>
    {data?.invoiceId && <a className="tw-ac-button" href={`/api/invoices/${data.invoiceId}/document?format=pdf`} target="_blank" rel="noreferrer">Issued invoice</a>}
    {data?.taxInvoices.map(file => <button key={file.id} type="button" className="tw-ac-button" onClick={() => void view(file.id, true)}>Tax invoice · {file.file_name}</button>)}
    {data?.proofs.map(file => <button key={file.id} type="button" className="tw-ac-button" onClick={() => void view(file.id, false)}>{file.file_name}</button>)}
    <AccountingAttachments journalId={journalId} canWrite={canWrite}/>
    {error && <span role="alert">{error}</span>}
  </div>;
}
