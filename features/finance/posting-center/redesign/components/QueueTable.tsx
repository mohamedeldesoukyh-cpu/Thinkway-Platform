/* ==========================================================================
   The results table.

   Column order is fixed by the brief and unchanged:
     Select | Date | Number | Client / vendor | Campaign | Currency |
     Net | VAT | Total | Accounting status

   What changed is inside the last cell. Today it carries, run together in
   one paragraph soup: the status text, the View JV link, the Invoice
   allocations button, the ineligibility reason, any accrual lines and any
   per-item error. Here each of those is a distinct, labelled thing with its
   own treatment, so an error cannot be mistaken for a reason and a reason
   cannot be mistaken for a status.

   Below 900px the table becomes stacked cards with labelled fields, because
   a 1100px-minimum table on a phone is a horizontal-scroll puzzle. The
   figures keep their alignment and tabular digits in both layouts.
   ========================================================================== */
import React from 'react';
import type { Row } from '../types';
import { money, postingDocumentDate, postingDocumentNumber } from '../format';
import { Check, External, Lock, Warn } from './icons';
import { PostingErrorHelp, postingErrorGuidance } from './PostingErrorHelp';

export const COLUMNS = ['Select', 'Date', 'Number', 'Client / vendor',
  'Campaign', 'Currency', 'Net', 'VAT', 'Total', 'Accounting status'] as const;

export function QueueTable({
  rows, selected, errors, posted, manage, busy, company,
  onToggle, onAllocations,
}: {
  rows: Row[];
  selected: Set<string>;
  errors: Record<string, string>;
  posted: boolean;
  manage: boolean;
  busy: boolean;
  company: string;
  onToggle: (r: Row, on: boolean) => void;
  onAllocations: (r: Row) => void;
}) {
  const key = (r: Row) => r.type + ':' + r.id;

  return (
    <div className="pa-tablewrap">
      <table className="pa-table">
        <thead>
          <tr>
            {COLUMNS.map(h => (
              <th key={h} scope="col"
                className={['Net', 'VAT', 'Total'].includes(h) ? 'pa-num' : undefined}>
                {h === 'Select' ? <span className="pa-sr">Select</span> : h}
              </th>))}
          </tr>
        </thead>
        <tbody>
          {rows.map(r => {
            const k = key(r);
            const on = selected.has(k);
            const blocked = !posted && !r.eligible;
            const err = errors[k];
            return (
              <tr key={k} className={(on ? 'is-sel' : '') + (err ? ' is-err' : '')}>
                <td data-label="Select">
                  <span className="pa-check">
                    <input type="checkbox"
                      /* Use the same reference in visible and accessible labels. */
                      aria-label={`Select ${postingDocumentNumber(r.number,r.type)}`}
                      checked={on}
                      disabled={busy || !manage || blocked}
                      onChange={e => onToggle(r, e.target.checked)} />
                    <span aria-hidden="true"><Check /></span>
                  </span>
                </td>

                <td data-label="Date" className="pa-nowrap">
                  {postingDocumentDate(r.date)}</td>

                <td data-label="Number" className="pa-no">
                  <span title={postingDocumentNumber(r.number,r.type)}>
                    {postingDocumentNumber(r.number, r.type)}</span></td>

                <td data-label="Client / vendor">{r.party}</td>
                <td data-label="Campaign" className="pa-dim">{r.campaign || '—'}</td>
                <td data-label="Currency" className="pa-ccy">{r.currency}</td>

                <td data-label="Net" className="pa-num">{money(r.net)}</td>
                <td data-label="VAT" className="pa-num">{money(r.tax)}</td>
                <td data-label="Total" className="pa-num pa-num--b">{money(r.total)}</td>

                <td data-label="Accounting status">
                  <div className="pa-status">
                    <span className={'pa-pill ' + (r.status === 'posted'
                      ? 'pa-pill--posted' : 'pa-pill--unposted')}>{r.status}</span>

                    {r.journal && (
                      <a target="_blank" rel="noopener noreferrer" className="pa-jv"
                        href={`/accounting?company=${company}&journal=${r.journal}#journals`}>
                        View JV <External /></a>)}

                    {blocked && (
                      <React.Fragment>
                      <p className="pa-reason">
                        <Lock /> <span><b>Cannot post.</b> {r.reason.startsWith('Select an active') ? postingErrorGuidance(r.reason, posted).title : r.reason}</span></p>
                      {r.reason.startsWith('Select an active') && <PostingErrorHelp error={r.reason} posted={posted} company={company} journal={null} />}
                      </React.Fragment>)}

                    {r.accruals?.map((a, i) => (
                      <p className="pa-accrual" key={i}>
                        Net cost accrual: <b>{money(a.amount)} {a.currency}</b>
                        {' · '}{a.reference}</p>))}

                    {posted && r.type.endsWith('_note') && (
                      <button type="button" className="pa-btn pa-btn--xs"
                        disabled={busy} onClick={() => onAllocations(r)}>
                        Invoice allocations</button>)}

                    {err && (
                      <React.Fragment>
                        <p className="pa-rowerr" role="alert" title={postingErrorGuidance(err, posted).steps[0]}>
                          <Warn /> <span>{postingErrorGuidance(err, posted).title}</span></p>
                        <PostingErrorHelp error={err} posted={posted} company={company} journal={r.journal} />
                      </React.Fragment>)}
                  </div>
                </td>
              </tr>);
          })}
        </tbody>
      </table>
    </div>
  );
}
