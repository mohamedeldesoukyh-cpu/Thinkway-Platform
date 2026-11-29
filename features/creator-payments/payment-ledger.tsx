"use client";

import { useState } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { ReceiptText } from 'lucide-react';
import { VendorIoInfluencerCell } from '@/features/io/components/vendor-io-influencer-cell';
import { VendorIoLink } from './vendor-io-link';
import { PaymentRecordEditor } from './payment-record-editor';
import type { PaymentBatch, PaymentEntry, PaymentRow } from './model';

const amount = (entry: PaymentEntry) => `${entry.payment_currency} ${Number(entry.payment_amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const paidDate = (entry: PaymentEntry) => ['paid','revision_pending'].includes(entry.status) && !entry.cleared_at
    ? entry.payment_date ? new Date(entry.payment_date + 'T12:00:00Z').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'Date not recorded'
    : 'Not paid';
const status = (entry: PaymentEntry) => entry.cleared_at ? 'Cleared' : entry.status === 'revision_pending' ? 'Pending cost revision' : entry.status === 'exported' ? 'Pending bank result' : entry.status === 'paid' ? 'Paid' : entry.status === 'failed' ? 'Failed' : entry.status;
// The application numbers payments within each assignment. Keep that real identity;
// the reference's campaign-wide PAY serial is sample data, not an application field.
const paymentNumber = (entry: PaymentEntry) => entry.payment_sequence ? `Payment ${entry.payment_sequence}` : 'Unnumbered payment';

export function PaymentLedger({ rows, batches, canWrite, onSaved, onExport }: {
    rows: PaymentRow[]; batches: PaymentBatch[]; canWrite: boolean;
    onSaved: (row?: PaymentRow) => void | Promise<void>; onExport: () => void;
}) {
    const [creator, setCreator] = useState('');
    const [search,setSearch]=useState('');
    const [detail, setDetail] = useState<{ row: PaymentRow; entry: PaymentEntry } | null>(null);
    const [editor, setEditor] = useState<{ row: PaymentRow; payment?: PaymentEntry; clear?: boolean } | null>(null);
    const entries = new Map<string, { row: PaymentRow; entry: PaymentEntry }>();
    for (const row of rows) for (const entry of row.history ?? []) entries.set(entry.id, { row, entry });
    for (const batch of batches) for (const entry of batch.entries) {
        const row = rows.find(row => row.assignmentId === entry.assignment_id);
        if (row && !entries.has(entry.id)) entries.set(entry.id, { row, entry });
    }
    const recordRow = rows.find(row => row.assignmentId === creator);
    return <section className="cp-panel cp-ledger" aria-label="Creator payment records">
        <div className="cp-panel-head"><h2>Payment records</h2><span>{entries.size} records</span>
            <div className="cp-head-actions"><input className="in" aria-label="Search payment records" placeholder="Search creator or IO…" value={search} onChange={e=>setSearch(e.target.value)}/>
                {canWrite && <><select aria-label="Creator to record payment" value={creator} onChange={e => setCreator(e.target.value)}><option value="">Select creator…</option>{rows.filter(row => row.payable !== false).map(row => <option key={row.assignmentId} value={row.assignmentId}>{row.creator} · {row.ioNumber}</option>)}</select>
                <button className="cp-button primary" disabled={!recordRow || recordRow.payable === false} onClick={() => { if (recordRow) setEditor({ row: recordRow }); }}>Record payment</button></>}
            </div>
        </div>
        <div className="cp-table-scroll" tabIndex={0} role="region" aria-label="Creator payment records table"><table className="cp-table cp-ledger-table">
            <colgroup>{[138,144,undefined,128,200,104,118].map((width, i) => <col key={i} style={{ width }}/>)}</colgroup>
            <thead><tr>{['Payment #','Against Vendor IO','Creator','Amount','PY Acc.','Status','Paid date'].map(label => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>{[...entries.values()].filter(({row})=>`${row.creator} ${row.username??''} ${row.ioNumber}`.toLowerCase().includes(search.toLowerCase())).map(({ row, entry }) => <tr key={entry.id} className={entry.status==='revision_pending'?'cp-held-payment':undefined}>
                <td data-label="Payment" className="cp-code"><button className="cp-ledger-open" aria-label={`Open ${paymentNumber(entry)} for ${row.creator}`} onClick={() => setDetail({ row, entry })}>{paymentNumber(entry)}</button></td>
                <td data-label="Vendor IO" className="cp-code"><VendorIoLink id={row.ioId} number={row.ioNumber}/></td>
                <td data-label="Creator"><VendorIoInfluencerCell creatorId={row.creatorId} name={row.creator} handle={row.username}/></td>
                <td data-label="Amount" className="numeric">{amount(entry)}</td>
                <td data-label="PY Acc.">{entry.paying_account?.name??"Not recorded"}</td><td data-label="Status"><span className={`cp-pill ${!entry.cleared_at && entry.status === 'paid' ? 'bg-green-50 text-green-700' : 'bg-slate-100 text-slate-600'}`}>{status(entry)}</span></td>
                <td data-label="Paid date">{paidDate(entry)}</td>
            </tr>)}{!entries.size && <tr><td colSpan={7} className="cp-empty">No payment records yet. Use Record payment for payments already made, or Payment planning to prepare a bank export.</td></tr>}{entries.size>0&&![...entries.values()].some(({row})=>`${row.creator} ${row.username??''} ${row.ioNumber}`.toLowerCase().includes(search.toLowerCase()))&&<tr><td colSpan={7} className="cp-empty">No records match your search.</td></tr>}</tbody>
        </table></div>
        <p className="cp-note">Recorded payments and bank export results. Pending exports remain pending until you confirm the bank result. Clearing a record does not reverse a bank transfer.</p>
        <Dialog open={!!detail} onOpenChange={open => { if (!open) setDetail(null); }}><DialogContent className="cp-payment-detail-drawer cp-payment-record-drawer cp-redesign-drawer left-auto right-0 top-0 translate-x-0 translate-y-0">
            <header className="cp-record-heading"><span className="cp-record-icon"><ReceiptText size={22} aria-hidden="true"/></span><div><DialogDescription>Creator payment</DialogDescription><DialogTitle>{detail ? paymentNumber(detail.entry) : 'Payment details'}</DialogTitle></div></header>
            {detail && <><div className="cp-record-amount"><span>Payment amount</span><strong>{amount(detail.entry)}</strong><span className={`cp-record-status ${!detail.entry.cleared_at && detail.entry.status === 'paid' ? 'is-paid' : ''}`}>{status(detail.entry)}</span></div>
            <section className="cp-record-creator"><h3>Creator</h3><VendorIoInfluencerCell creatorId={detail.row.creatorId} name={detail.row.creator} handle={detail.row.username}/>{detail.row.username&&<small>@{detail.row.username.replace(/^@/,'')}</small>}<div><span>Against Vendor IO</span><VendorIoLink id={detail.row.ioId} number={detail.row.ioNumber}/></div></section>
            <section className="cp-payment-detail-section cp-record-facts"><h3>Payment details</h3><dl>{[
                ['PY Acc.',detail.entry.paying_account?.name || 'Not recorded'],['Paid date',paidDate(detail.entry)],['Reference',detail.entry.bank_reference || 'Not provided'],['Original amount',`${detail.entry.original_currency} ${Number(detail.entry.original_amount).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}`]
            ].map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>
            <div className="cp-drawer-actions"><button className="cp-button" onClick={() => setDetail(null)}>Close</button>
                {canWrite && !detail.entry.cleared_at && detail.entry.status === 'paid' && <><button className="cp-button cp-clear-payment" onClick={() => { setEditor({ row: detail.row, payment: detail.entry, clear: true }); setDetail(null); }}>Clear payment</button><button className="cp-button primary" onClick={() => { setEditor({ row: detail.row, payment: detail.entry }); setDetail(null); }}>Edit payment</button></>}
                {detail.entry.status === 'exported' && !detail.entry.cleared_at && <button className="cp-button" onClick={() => { setDetail(null); onExport(); }}>Open bank export results</button>}
            </div></>}
        </DialogContent></Dialog>
        {editor && <PaymentRecordEditor {...editor} onClose={() => setEditor(null)} onSaved={onSaved}/>}
    </section>;
}
