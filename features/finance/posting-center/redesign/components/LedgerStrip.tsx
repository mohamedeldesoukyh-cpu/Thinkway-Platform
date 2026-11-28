/* ==========================================================================
   The ledger strip.

   The question someone arrives at this page with is not "what are the
   filters". It is: what is waiting, what is it worth, and can I post it?
   The first version made them browse, read a table and start ticking boxes
   before any of that was answerable. This answers it in one line, from the
   page the queue already fetched — no extra request, no new business rule.

   It is a derived summary, not a new feature: every number here comes from
   rows already on screen. Flagged as a proposed addition in CHANGES.md §B10.
   ========================================================================== */
import React from 'react';
import type { Row } from '../types';
import { money, totalsByCurrency } from '../format';
import { Lock, Ok, Warn } from './icons';

export function LedgerStrip({ rows, posted, more, loading }: {
  rows: Row[];
  posted: boolean;
  /** true when the queue has further pages, so the figures are page-scoped */
  more: boolean;
  loading?: boolean;
}) {
  if (loading) {
    return (
      <div className="pa-strip pa-strip--skel" aria-hidden="true">
        <span /><span /><span />
      </div>);
  }
  if (rows.length === 0) return null;

  const ready = rows.filter(r => posted || r.eligible);
  const blocked = rows.filter(r => !posted && !r.eligible);
  const totals = totalsByCurrency(ready);

  /* the distinct reasons, so "why is anything blocked" is answered here
     rather than by hunting down the table */
  const reasons = [...new Set(blocked.map(r => r.reason).filter(Boolean))];

  return (
    <div className="pa-strip" role="group"
      aria-label={posted ? 'Posted this page' : 'Waiting to post'}>

      <div className="pa-strip__cell">
        <span className="pa-strip__k">
          {posted ? <Ok /> : null}
          {posted ? 'Posted' : 'Ready to post'}</span>
        <strong className="pa-strip__v">{ready.length}</strong>
        <span className="pa-strip__u">
          document{ready.length === 1 ? '' : 's'}</span>
      </div>

      {blocked.length > 0 && (
        <div className="pa-strip__cell pa-strip__cell--blocked">
          <span className="pa-strip__k"><Lock /> Blocked</span>
          <strong className="pa-strip__v">{blocked.length}</strong>
          <span className="pa-strip__u" title={reasons.join(' · ')}>
            {reasons.length === 1 ? reasons[0]
              : `${reasons.length} reasons`}</span>
        </div>)}

      <div className="pa-strip__cell pa-strip__cell--value">
        <span className="pa-strip__k">
          {posted ? 'Value posted' : 'Value waiting'}</span>
        <span className="pa-strip__money">
          {totals.length === 0 ? <strong className="pa-strip__v">—</strong>
            : totals.map(t => (
              <span className="pa-strip__amt" key={t.currency}>
                <i>{t.currency}</i><b>{money(t.total)}</b>
              </span>))}
        </span>
        {totals.length > 1 && (
          <span className="pa-strip__u">listed per currency, never added</span>)}
      </div>

      {more && (
        <p className="pa-strip__note">
          <Warn /> <span>This page only. Use <b>Select all in period</b> to
            work on every page at once.</span></p>)}
    </div>
  );
}
