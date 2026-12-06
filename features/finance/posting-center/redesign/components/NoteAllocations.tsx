import {formatDocumentNumberForDisplay} from "@/lib/documents/format-document-number";
/* ==========================================================================
   Invoice allocation panel.

   Placement is unchanged: an inline bordered section above the status and
   results card, beneath the filters. Wording, column set, button labels and
   the confirmation are all preserved.

   Added (CHANGES.md §B4): a remaining-to-allocate figure, a totals row, and
   per-field validation against the route's own limits — at most two
   decimals, no negatives, at most 16 whole digits, at most 200 lines. The
   server stays authoritative; this just stops the obvious rejections before
   a round trip.
   ========================================================================== */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AllocationData, PostingApi, Row } from '../types';
import { ALLOCATION_LINE_LIMIT } from '../types';
import {
  AMOUNT_MESSAGE, allocationLines, checkAmount, money, sumAmounts, cents, decimal,
} from '../format';
import { ConfirmDialog } from './ConfirmDialog';
import { Lock, Spin, Warn } from './icons';

export function NoteAllocations({
  api, company, note, manage, onClose, onBusyChange,
}: {
  api: PostingApi;
  company: string;
  note: Row;
  manage: boolean;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [data, setData] = useState<AllocationData | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const saving = useRef(false);
  useEffect(() => { onBusyChange(busy); return () => onBusyChange(false); }, [busy, onBusyChange]);

  useEffect(() => {
    let live = true;
    api.allocations({ company, type: note.type, id: note.id })
      .then(d => {
        if (!live) return;
        setData(d);
        /* existing positive allocations are prefilled to 2 decimals; every
           other cell starts blank */
        setAmounts(Object.fromEntries(d.invoices.map(i =>
          [i.id, cents(i.allocated) > BigInt(0) ? decimal(cents(i.allocated)) : ''])));
      })
      .catch(e => { if (live) setError(e?.message || 'Could not load allocations'); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [api, company, note.type, note.id]);

  const problems = useMemo(() => {
    const out: Record<string, string> = {};
    if (!data) return out;
    for (const inv of data.invoices) {
      const p = checkAmount(amounts[inv.id] ?? '');
      if (p) out[inv.id] = AMOUNT_MESSAGE[p];
    }
    return out;
  }, [amounts, data]);

  const lines = allocationLines(amounts);
  const entered = sumAmounts(amounts);
  const noteTotal = cents(data?.note.total ?? 0);
  const remaining = noteTotal - cents(entered);
  const tooManyLines = lines.length > ALLOCATION_LINE_LIMIT;
  const blocked = Object.keys(problems).length > 0 || tooManyLines;

  const setAmount = (id: string, v: string) => {
    setConfirm(false);                       // editing dismisses the confirmation
    setAmounts(a => ({ ...a, [id]: v }));
  };

  async function save() {
    if (!data || !manage || blocked || saving.current) return;
    saving.current = true;
    setBusy(true); setError('');
    try {
      await api.allocate({
        company, type: note.type, id: note.id,
        operation: 'allocate', version: data.note.version, lines,
      });
      setConfirm(false);
      onClose();                              // success closes and re-browses
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save allocations');
      setConfirm(false);                      // panel stays open, edits kept
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const readOnly = !manage;

  return (
    <section className="pa-card pa-alloc" aria-label="Note invoice allocations">
      <div className="pa-card__h">
        <h2>Invoice allocations{data ? ` · ${formatDocumentNumberForDisplay(data.note.number)}` : ''}</h2>
        <span className="pa-sp" />
        <button type="button" className="pa-btn" disabled={busy} onClick={onClose}>
          Close allocations</button>
      </div>

      <div className="pa-card__b">
        {error && (
          <p className="pa-note pa-note--bad" role="alert">
            <Warn /> <span>{error}</span></p>)}

        {busy && !data && (
          <p className="pa-loading" role="status"><Spin /> Loading…</p>)}

        {data && (<>
          <p className="pa-alloc__intro">
            Note amount: <b>{money(data.note.total)} {data.note.currency}</b>.
            Allocate against related invoices. Credits reduce outstanding;
            debits increase it. Cash received or paid stays separate.
          </p>
          <p className="pa-alloc__warn">
            Clear allocations before unposting or revising a linked document.
            Changes require unlocked documents in open periods.
          </p>

          {readOnly && (
            <p className="pa-note pa-note--info">
              <Lock /> <span>Read-only. You can review these allocations but
                not change them.</span></p>)}

          <fieldset className="pa-fs" disabled={busy || readOnly}>
            <legend className="pa-sr">Allocate this note against invoices</legend>

            {data.invoices.length === 0 ? (
              <p className="pa-empty">No posted invoices for this party and
                currency.</p>
            ) : (<>
              <div className="pa-tablewrap">
                <table className="pa-table pa-table--alloc">
                  <thead>
                    <tr>
                      <th scope="col">Invoice</th>
                      <th scope="col">Date</th>
                      <th scope="col" className="pa-num">Original total</th>
                      <th scope="col" className="pa-num">Cash settled</th>
                      <th scope="col" className="pa-num">Outstanding</th>
                      <th scope="col" className="pa-num">Allocate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.invoices.map(inv => {
                      const problem = problems[inv.id];
                      return (
                        <tr key={inv.id} className={problem ? 'is-err' : undefined}>
                          <td data-label="Invoice">
                            <span className="pa-no">{formatDocumentNumberForDisplay(inv.number)}</span>
                            {inv.id === data.note.invoice && (
                              <em className="pa-tag">Related invoice</em>)}
                            {inv.locked && (
                              <em className="pa-tag pa-tag--lock">
                                <Lock /> Locked</em>)}
                          </td>
                          <td data-label="Date" className="pa-nowrap">{inv.date}</td>
                          <td data-label="Original total" className="pa-num">
                            {money(inv.total)}</td>
                          {/* cash settled is NOT an allocation: it is money
                              that actually moved, and the two must not read
                              as the same kind of thing */}
                          <td data-label="Cash settled" className="pa-num pa-dim">
                            {money(inv.paid)}</td>
                          <td data-label="Outstanding" className="pa-num">
                            {money(inv.outstanding)}</td>
                          <td data-label="Allocate" className="pa-num">
                            <input
                              className={'pa-amount' + (problem ? ' is-err' : '')}
                              aria-label={`Allocate ${formatDocumentNumberForDisplay(inv.number)}`}
                              aria-invalid={problem ? true : undefined}
                              aria-describedby={problem ? `err-${inv.id}` : undefined}
                              inputMode="decimal"
                              disabled={inv.locked}
                              value={amounts[inv.id] ?? ''}
                              onChange={e => setAmount(inv.id, e.target.value)} />
                            {problem && (
                              <span className="pa-fielderr" id={`err-${inv.id}`}
                                role="alert">{problem}</span>)}
                          </td>
                        </tr>);
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row" colSpan={5}>Allocated on this note</th>
                      <td className="pa-num pa-num--b">
                        {money(entered)} {data.note.currency}</td>
                    </tr>
                    <tr>
                      <th scope="row" colSpan={5}>
                        {remaining < BigInt(0) ? 'Over-allocated by' : 'Unallocated balance'}
                      </th>
                      <td className={'pa-num pa-num--b'
                        + (remaining < BigInt(0) ? ' pa-over' : '')}>
                        {money(decimal(remaining < BigInt(0) ? -remaining : remaining))} {data.note.currency}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {remaining < BigInt(0) && (
                <p className="pa-note pa-note--warn" role="status">
                  <Warn /> <span>You have allocated more than the note is
                    worth. The server will reject this.</span></p>)}
              {tooManyLines && (
                <p className="pa-note pa-note--bad" role="alert">
                  <Warn /> <span>{lines.length} lines. At most
                    {' '}{ALLOCATION_LINE_LIMIT} can be saved at once.</span></p>)}

              <p className="pa-fine">
                An allocation is a linkage between this note and these
                invoices. It changes outstanding balances. It is not a cash
                receipt or payment, and it does not create another journal.
              </p>

              <div className="pa-actions">
                <button type="button" className="pa-btn pa-btn--pri"
                  disabled={blocked}
                  onClick={() => setConfirm(true)}>Save allocations</button>
                <button type="button" className="pa-btn"
                  onClick={() => { setAmounts({}); setConfirm(false); }}>
                  Clear amounts</button>
                <span className="pa-fine pa-fine--inline">
                  Clear amounts only empties these boxes. Nothing is saved
                  until you confirm.</span>
              </div>
            </>)}
          </fieldset>
        </>)}
      </div>

      <ConfirmDialog
        open={confirm}
        label="Confirm note allocations"
        title="Apply these invoice allocations?"
        message={'Apply these invoice allocations? This changes outstanding '
          + 'balances without creating another financial entry.'}
        detail={data ? (
          <ul className="pa-modal__list">
            <li><span>Note</span><b>{formatDocumentNumberForDisplay(data.note.number)}</b></li>
            <li><span>Lines</span><b>{lines.length}</b></li>
            <li><span>Allocated</span>
              <b>{money(entered)} {data.note.currency}</b></li>
            <li><span>Unallocated balance</span>
              <b>{money(decimal(remaining < BigInt(0) ? BigInt(0) : remaining))} {data.note.currency}</b></li>
          </ul>) : undefined}
        confirmLabel="Confirm allocations"
        busy={busy}
        onConfirm={() => void save()}
        onCancel={() => setConfirm(false)} />
    </section>
  );
}
