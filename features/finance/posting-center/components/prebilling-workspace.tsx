'use client';
import { useCallback, useEffect, useState } from 'react';
import { formatDocumentNumberForDisplay as documentNumber } from '@/lib/documents/format-document-number';

type Movement = { journal: string; number: string; date: string; year: string; kind: string; amount: string; status: string };
type Source = { journal: string; number: string; year: string; invoice: string | null; invoiceNumber: string | null; pending: boolean };
type Row = { id: string; campaign: string; assignment: string; name: string; account: string; currency: string; original: string; adjustments: string; total: string; achieved: string; recognized: string; remaining: string; available: string; pending: boolean; journal: string; number: string; date: string; year: string; sources: Source[]; movements: Movement[] };
type Selection = { amount: string; request: string };
const money = (value: string) => Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const control = 'rounded border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-50';

export function PrebillingWorkspace({ company, manage, today }: { company: string | null; manage: boolean; today: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [view, setView] = useState<'remaining' | 'posted'>('remaining');
  const [selection, setSelection] = useState<Record<string, Selection>>({});
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [search, setSearch] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const refresh = useCallback(async () => {
    if (!company) return;
    const response = await fetch('/api/accounting/prebilling?' + new URLSearchParams({ company }), { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Could not load prebilling');
    setRows(data);
  }, [company]);
  useEffect(() => { setSelection({}); setRows([]); setBusy(true); refresh().catch(e => setMessage(e.message)).finally(() => setBusy(false)); }, [refresh]);
  const selected = rows.filter(row => selection[row.id]);
  const valid = selected.length > 0 && selected.every(row => !row.pending && Number(selection[row.id].amount) > 0 && Number(selection[row.id].amount) <= Number(row.available) && /^\d+(\.\d{1,2})?$/.test(selection[row.id].amount) && date >= row.date) && date <= today;
  const visible = rows.filter(row => (view === 'remaining' ? row.pending || Number(row.remaining) > 0 : !row.pending && Number(row.remaining) <= 0) && `${row.campaign} ${row.name} ${row.assignment} ${row.sources.map(s => documentNumber(s.invoiceNumber || s.number)).join(' ')}`.toLowerCase().includes(search.toLowerCase()));
  const journalLink = (journal: string, year: string) => '/accounting?' + new URLSearchParams({ company: company || '', journal, ...(year ? { year } : {}) }) + '#journals';
  const post = async () => {
    setConfirm(false); setBusy(true); setMessage(''); const failures: Record<string, string> = {}; let count = 0;
    for (const row of selected) {
      try {
        const response = await fetch('/api/accounting/prebilling', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ company, id: row.id, amount: selection[row.id].amount, request: selection[row.id].request, date, total: row.total, recognized: row.recognized, achieved: row.achieved }) });
        const data = await response.json(); if (!response.ok) throw Error(data.error || 'Posting failed');
        count++; setSelection(previous => { const next = { ...previous }; delete next[row.id]; return next; });
      } catch (error) { failures[row.id] = error instanceof Error ? error.message : 'Posting failed'; }
    }
    setErrors(failures); setMessage(`${count} achievement JV${count === 1 ? '' : 's'} posted.${Object.keys(failures).length ? ' Review the failed rows below.' : ''}`);
    try { await refresh(); } catch (error) { setMessage(previous => previous + ' ' + (error instanceof Error ? error.message : 'Refresh failed')); }
    setBusy(false);
  };
  return <section className="space-y-4 rounded border border-slate-200 bg-white p-4 text-slate-900" aria-label="Prebilling recognition">
    <div><h2 className="text-xl font-semibold">Prebilling</h2><p className="text-sm text-slate-600">Each live assignment line makes its full value available. Choose how much to move to revenue. Corrections revise the same source JV; achievements use separate JVs.</p></div>
    <div className="flex flex-wrap items-center gap-2">
      <button className={control} aria-pressed={view === 'remaining'} onClick={() => { setView('remaining'); setSelection({}); }} disabled={busy}>Prebilling / remaining</button>
      <button className={control} aria-pressed={view === 'posted'} onClick={() => { setView('posted'); setSelection({}); }} disabled={busy}>Posted / completed</button>
      <input className={control} placeholder="Search campaign, line or invoice" aria-label="Search prebilling" value={search} onChange={e => setSearch(e.target.value)} />
      <button className={control} disabled={busy} onClick={async () => { setBusy(true); try { await refresh(); setMessage('Updated'); } catch (e) { setMessage(e instanceof Error ? e.message : 'Refresh failed'); } finally { setBusy(false); } }}>Refresh</button>
      <label className="text-sm">Posting date <input type="date" className={control} max={today} value={date} disabled={busy} onChange={e => { setDate(e.target.value); setSelection(previous => Object.fromEntries(Object.entries(previous).map(([id, value]) => [id, { ...value, request: crypto.randomUUID() }]))); }} /></label>
      <button className="rounded bg-blue-700 px-4 py-2 text-sm text-white disabled:opacity-50" disabled={busy || !manage || !valid} onClick={() => setConfirm(true)}>Review &amp; post selected ({selected.length})</button>
    </div>
    {message && <p role="status" className="rounded border p-3 text-sm">{message}</p>}
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-left"><tr>{['Select', 'Invoice / assignment', 'Currency', 'Prebilling amount', 'Corrections', 'Achieved', 'Recognized', 'Remaining', 'Available to post', 'Amount to post'].map(label => <th key={label} className="whitespace-nowrap p-2">{label}</th>)}</tr></thead>
      <tbody>{visible.map(row => <tr key={row.id} className="border-b align-top">
        <td className="p-2"><input type="checkbox" aria-label={`Select ${documentNumber(row.assignment)} ${row.account}`} checked={!!selection[row.id]} disabled={busy || !manage || row.pending || Number(row.available) <= 0} onChange={e => { const checked = e.target.checked; setSelection(previous => { const next = { ...previous }; if (checked) next[row.id] = { amount: row.available, request: crypto.randomUUID() }; else delete next[row.id]; return next; }); }} /></td>
        <td className="min-w-72 p-2"><strong>{row.campaign}</strong><div>{documentNumber(row.assignment)} · {row.name}</div><div className="text-xs text-slate-500">{row.account}</div>
          <a className="text-blue-700 underline" href={journalLink(row.journal, row.year)} target="_blank" rel="noreferrer">{documentNumber(row.number)}</a>
          {row.sources.map(source => <div key={source.journal}><a className="text-blue-700 underline" href={source.invoice ? `/billing/invoices/${source.invoice}` : journalLink(source.journal, source.year)} target="_blank" rel="noreferrer">{documentNumber(source.invoiceNumber || source.number)}</a> · <a className="text-blue-700 underline" href={journalLink(source.journal, source.year)} target="_blank" rel="noreferrer">{documentNumber(source.number)}</a>{source.pending && ' · Pending'}</div>)}
          {row.pending && <p className="text-amber-800">Pending correction. Repost the source invoice above to continue.</p>}
          {errors[row.id] && <p role="alert" className="text-red-700">{errors[row.id]}</p>}
          {row.movements.length > 0 && <details><summary className="cursor-pointer text-blue-700">Achievement &amp; adjustment JVs ({row.movements.length})</summary>{row.movements.map(m => <div key={m.journal}><a className="underline" href={journalLink(m.journal, m.year)} target="_blank" rel="noreferrer">{documentNumber(m.number)}</a> · {m.kind === 'recognition' ? 'Achievement' : 'Adjustment'} · {money(m.amount)} {row.currency} · {m.status}</div>)}</details>}
        </td><td className="p-2">{row.currency}</td>{[row.original, row.adjustments, row.achieved, row.recognized, row.remaining, row.available].map((v, i) => <td key={i} className="whitespace-nowrap p-2 text-right tabular-nums">{money(v)}</td>)}
        <td className="p-2"><input aria-label={`Amount to post ${documentNumber(row.assignment)} ${row.account}`} type="number" min="0.01" max={row.available} step="0.01" className="w-32 rounded border p-2" disabled={busy || !selection[row.id]} value={selection[row.id]?.amount || ''} onChange={e => { const amount = e.target.value; setSelection(previous => ({ ...previous, [row.id]: { amount, request: crypto.randomUUID() } })); }} /></td>
      </tr>)}</tbody></table></div>
    {!visible.length && <p className="py-6 text-center text-slate-500">{busy ? 'Loading prebilling…' : 'No matching prebilling lines.'}</p>}
    <p className="text-xs text-slate-500">Amounts exclude VAT. Completed lines appear in Posted / completed. To correct an invoice, use its normal unpost/repost workflow; linked JVs return to Pending together.</p>
    {confirm && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"><div role="dialog" aria-modal="true" aria-labelledby="prebilling-confirm" className="max-h-[85vh] w-full max-w-xl overflow-auto rounded-xl bg-white p-6 shadow-xl"><h3 id="prebilling-confirm" className="text-lg font-semibold">Post achieved amounts to revenue</h3><p className="my-3 text-sm">A new JV for each selected line will debit prebilling and credit revenue on {date}. This achievement does not change the source JV or VAT.</p><ul className="space-y-2">{selected.map(row => <li key={row.id}>{documentNumber(row.assignment)} · {money(selection[row.id].amount)} {row.currency}</li>)}</ul><div className="mt-5 flex justify-end gap-3"><button className={control} onClick={() => setConfirm(false)}>Cancel</button><button autoFocus className="rounded bg-blue-700 px-4 py-2 text-white" disabled={!valid} onClick={post}>Post achievement JVs</button></div></div></div>}
  </section>;
}
