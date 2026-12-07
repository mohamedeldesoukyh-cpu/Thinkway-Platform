/* ==========================================================================
   Post to Accounting — the page.

   Replaces features/finance/posting-center/components/
   accounting-posting-queue.tsx and posting-page-header.tsx.

   Structure, top to bottom:
     header (+ outbound links) · guidance · Document selection ·
     allocation panel when open · result banner · results card
       (selection toolbar · table · pagination)
     confirmations as modals

   Financial logic, permissions, validations, journal numbering and the API
   contract are untouched. Every behaviour change is listed in CHANGES.md
   and marked in the comments below with its section.
   ========================================================================== */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {INVOICE_CHANGED} from '@/features/billing/invoice-change';
import type {
  DocType, PageProps, Row,
} from './types';
import { DOC_TYPES, REASON_MAX, REASON_MIN } from './types';
import { money, totalsByCurrency } from './format';
import { QueueTable } from './components/QueueTable';
import { NoteAllocations } from './components/NoteAllocations';
import { ConfirmDialog } from './components/ConfirmDialog';
import { LedgerStrip } from './components/LedgerStrip';
import {
  Check, Close, Doc, Dot, DotFill, External, Info, Left, Ok, Right, Search,
  Spin, Undo, Warn,
} from './components/icons';

type Feedback =
  | { kind: 'idle'; text: string }
  | { kind: 'info'; text: string }
  | { kind: 'error'; text: string }
  | { kind: 'result'; posted: number; failed: number; wasUnpost: boolean };

const INITIAL: Feedback = { kind: 'idle', text: 'Choose a document type and browse.' };

export function PostToAccounting(props: PageProps) {
  const { company, today, permissions, api } = props;
  const manage = permissions.manage;
  const container = useRef<HTMLDivElement>(null);
  // Measure this page, not the viewport: the application rail can change its width.
  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;
    const resize = () => {
      const width = element.getBoundingClientRect().width;
      element.dataset.layout = [width <= 1100 && 'compact', width <= 900 && 'stacked', width <= 620 && 'narrow'].filter(Boolean).join(' ');
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  /* ---- filters ---- */
  const [kind, setKind] = useState<DocType>('client_invoice');
  const [from, setFrom] = useState(today.slice(0, 4) + '-01-01');
  const [to, setTo] = useState(today);
  const [posted, setPosted] = useState(false);

  /* ---- queue ---- */
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [browsed, setBrowsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState<{ done: number; total: number } | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(INITIAL);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [reasonTouched, setReasonTouched] = useState(false);
  const [allocation, setAllocation] = useState<Row | null>(null);
  const [confirming, setConfirming] = useState(false);
  /* CHANGES.md §B3 — whether the current selection came from "Select all in
     period", so the toolbar can say what the batch actually covers */
  const [wholePeriod, setWholePeriod] = useState(false);
  const [allocationBusy, setAllocationBusy] = useState(false);
  const queueBusy = busy || allocationBusy;

  const key = (r: Row) => r.type + ':' + r.id;
  const writing = useRef(false);

  /* Changing any filter invalidates everything downstream. The current
     reset() leaves the reason and the status message behind; CHANGES.md §B2
     clears them too, so stale feedback cannot sit above fresh filters. */
  const reset = useCallback(() => {
    setAllocation(null);
    setRows([]);
    setSelected(new Set());
    setPage(0);
    setMore(false);
    setBrowsed(false);
    setConfirming(false);
    setErrors({});
    setWholePeriod(false);
    setReason('');
    setReasonTouched(false);
    setFeedback(INITIAL);
  }, []);

  const browse = useCallback(async (p = 0, o?: { kind?: DocType; posted?: boolean }) => {
    if (!company) return undefined;
    const k = o?.kind ?? kind;
    const pv = o?.posted ?? posted;
    setBusy(true); setConfirming(false); setErrors({});
    try {
      const d = await api.browse({ company, type: k, from, to, posted: pv, page: p });
      setRows(d.rows);
      setMore(d.more);
      setPage(p);
      setSelected(new Set());
      setWholePeriod(false);
      setBrowsed(true);
      setFeedback({
        kind: 'info',
        text: `${d.count} ${pv ? 'posted' : 'unposted'} documents in the selected period.`,
      });
      return d;
    } catch (e) {
      setFeedback({
        kind: 'error',
        text: e instanceof Error ? e.message : 'Could not load documents',
      });
      return undefined;
    } finally {
      setBusy(false);
    }
  },[api,company,kind,posted,from,to]);

  useEffect(() => {
    const refresh = () => { if (browsed && kind === 'cost' && !queueBusy && !confirming) void browse(page); };
    const storage = (event:StorageEvent) => { if(event.key===INVOICE_CHANGED) refresh(); };
    window.addEventListener(INVOICE_CHANGED,refresh);
    window.addEventListener('storage',storage);
    return () => {window.removeEventListener(INVOICE_CHANGED,refresh);window.removeEventListener('storage',storage);};
  },[browse,browsed,kind,queueBusy,confirming,page]);

  /** Select all in period walks every page for the current type, date range
     and view, and combines the retrieved rows into the table. It is not
     "select what is on screen". */
  async function selectAllInPeriod(o?: { kind?: DocType; posted?: boolean }) {
    if (!company) return;
    const k = o?.kind ?? kind;
    const pv = o?.posted ?? posted;
    setBusy(true); setConfirming(false);
    try {
      const all: Row[] = [];
      let p = 0, hasMore = true;
      while (hasMore) {
        const d = await api.browse({ company, type: k, from, to, posted: pv, page: p++ });
        all.push(...d.rows);
        hasMore = d.more;
        if (p > 2000) throw new Error('Narrow the date range');
      }
      setRows(all);
      setSelected(new Set(all.filter(r => pv || r.eligible).map(key)));
      setMore(false);
      setPage(0);
      setWholePeriod(true);
    } catch (e) {
      setFeedback({
        kind: 'error',
        text: e instanceof Error ? e.message : 'Could not select documents',
      });
    } finally {
      setBusy(false);
    }
  }

  /** One request per selected document, sequentially. Each is independent
     and atomic: a failure must not cancel the documents that succeeded. */
  async function execute() {
    if (!company || !manage || writing.current || !selected.size || (posted && reason.trim().length < REASON_MIN)) return;
    writing.current = true;
    const batch = rows.filter(r => selected.has(key(r)) && (posted || r.eligible));
    setBusy(true); setErrors({}); setConfirming(false);
    setRunning({ done: 0, total: batch.length });

    const failed: Record<string, string> = {};
    const done = new Set<string>();

    for (const row of batch) {
      if (done.has(key(row))) continue;
      try {
        if (posted) {
          const result = await api.unpost({
            company, type: row.type, id: row.id, operation: 'unpost',
            version: row.version, reason, token: row.token,
          });
          result?.documents.forEach(document => done.add(key(document as Row)));
        } else {
          await api.post({
            company, type: row.type, id: row.id, operation: 'post',
            token: row.token, version: row.version,
          });
        }
        done.add(key(row));
      } catch (e) {
        failed[key(row)] = e instanceof Error ? e.message : 'Posting failed';
      }
      setRunning(r => (r ? { ...r, done: r.done + 1 } : r));
    }

    /* successful rows leave the queue and the selection; failed rows stay
       selected, carrying their own error, so they can be retried */
    setRows(r => r.filter(x => !done.has(key(x))));
    setSelected(s => new Set([...s].filter(x => !done.has(x))));
    setErrors(failed);
    setFeedback({
      kind: 'result',
      posted: done.size,
      failed: Object.keys(failed).length,
      wasUnpost: posted,
    });
    setRunning(null);
    writing.current = false;
    setBusy(false);
    setWholePeriod(false);
  }

  /* ---- derived ---- */
  const selectedRows = useMemo(
    () => rows.filter(r => selected.has(key(r))), [rows, selected]);
  const totals = useMemo(() => totalsByCurrency(selectedRows), [selectedRows]);
  const eligibleCount = rows.filter(r => posted || r.eligible).length;
  const reasonTrimmed = reason.trim();
  const reasonValid = reasonTrimmed.length >= REASON_MIN;
  const canAct = !queueBusy && manage && selected.size > 0 && (!posted || reasonValid);



  if (!company) {
    return (
      <div ref={container} className="pa">
        <PageHeader company="" />
        <div className="pa-body">
          <p className="pa-note pa-note--warn" role="status">
            <Warn /> <span>Configure the accounting company before posting.</span></p>
        </div>
      </div>);
  }

  if (!permissions.read) {
    return (
      <div ref={container} className="pa">
        <PageHeader company="" />
        <div className="pa-body">
          <p className="pa-note pa-note--bad" role="alert">
            <Warn /> <span>Media Finance access required.</span></p>
        </div>
      </div>);
  }

  return (
    <div ref={container} className="pa">
      <PageHeader company={company} />

      <div className="pa-body">
        {!manage && (
          <p className="pa-note pa-note--info">
            <Info /> <span><b>Read-only.</b> You can browse documents and
              review allocations. Posting, unposting and editing allocations
              need Accounting manage permission.</span></p>)}

        {/* ------------------------------------------------------ query bar
            One line that reads as a question: which documents, over what
            period, in which state. The old version was a card with a grey
            header, a subtitle, four stacked label/control pairs and a
            footer sentence — five elements of chrome around four inputs. */}
        <form className="pa-query" onSubmit={e => { e.preventDefault(); void browse(); }}>
          <fieldset disabled={queueBusy}>
            <legend className="pa-sr">Choose a document type, period and posting status</legend>

            <label className="pa-q">
              <span>Documents</span>
              <span className="pa-q__wrap">
                <i className="pa-q__i" aria-hidden="true"><Doc /></i>
                <select aria-label="Document type" value={kind}
                  onChange={e => { setKind(e.target.value as DocType); reset(); }}>
                  {DOC_TYPES.map(t => (
                    <option key={t.value} value={t.value}>{t.label}</option>))}
                </select>
              </span>
            </label>

            <span className="pa-q__sep" aria-hidden="true" />

            <label className="pa-q pa-q--date">
              <span>From</span>
              <input type="date" value={from}
                onChange={e => { setFrom(e.target.value); reset(); }} />
            </label>
            <label className="pa-q pa-q--date">
              <span>To</span>
              <input type="date" value={to}
                onChange={e => { setTo(e.target.value); reset(); }} />
            </label>

            <span className="pa-q__sep" aria-hidden="true" />

            {/* two states, so two buttons rather than a dropdown you have to
                open to discover what the alternative is */}
            <div className="pa-seg" role="radiogroup" aria-label="Posting status">
              {[[false, 'Unposted'], [true, 'Posted']].map(([v, label]) => (
                <button type="button" key={String(v)} role="radio" tabIndex={posted === v ? 0 : -1}
                  onKeyDown={e => {
                    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
                      e.preventDefault();
                      const next = e.key === 'Home' ? false : e.key === 'End' ? true : !posted;
                      setPosted(next); reset();
                      const buttons = e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
                      buttons?.[next ? 1 : 0]?.focus();
                    }
                  }}
                  aria-checked={posted === v}
                  className={'pa-seg__b' + (posted === v ? ' is-on' : '')}
                  onClick={() => { setPosted(v as boolean); reset(); }}>
                  {/* the same hollow / filled mark the status column uses,
                      so the filter and the rows speak one language */}
                  {v ? <DotFill /> : <Dot />}
                  {label as string}</button>))}
            </div>

            <span className="pa-sp" />

            <button type="submit" className="pa-btn pa-btn--pri">
              {busy && !running
                ? <><Spin /> Browsing</>
                : <><Search /> Browse</>}</button>
          </fieldset>
        </form>

        {/* ---------------------------------------------- allocations */}
        {allocation && (
          <NoteAllocations key={company + allocation.type + allocation.id} api={api} company={company} note={allocation}
            manage={manage} onBusyChange={setAllocationBusy}
            onClose={() => { setAllocation(null); void browse(page); }} />)}

        {/* ---------------------------------------------- feedback */}
        {browsed || feedback.kind !== 'idle'
          ? <ResultBanner feedback={feedback} running={running} unposting={posted}
              /* the ledger strip states the count better than a sentence
                 can, so once there are rows the plain count is announced
                 but not drawn — one band instead of two saying the same
                 thing. CHANGES.md §B12. */
              quiet={browsed && rows.length > 0} />
          : <ZeroState posted={posted} />}

        {/* ---------------------------------------------- results */}
        {browsed && (
          <section className="pa-results" aria-labelledby="pa-res-h">
            <h2 id="pa-res-h" className="pa-sr">
              {posted ? 'Posted documents' : 'Unposted documents'}</h2>

            <LedgerStrip rows={rows} posted={posted} more={!wholePeriod && (more || page > 0)}
              loading={busy && rows.length === 0} />

            {rows.length > 0 && (
              <div className={'pa-act' + (selected.size > 0 ? ' is-live' : '')}>
                <span className="pa-check pa-check--all">
                  <input type="checkbox"
                    checked={selected.size > 0 && selected.size === eligibleCount}
                    ref={el => { if (el) {
                      el.indeterminate = selected.size > 0
                        && selected.size < eligibleCount;
                    } }}
                    disabled={queueBusy || !manage || eligibleCount === 0}
                    aria-label={selected.size === eligibleCount
                      ? 'Clear the selection'
                      : `Select all ${eligibleCount} eligible documents on this page`}
                    onChange={e => {
                      setConfirming(false);
                      setWholePeriod(false);
                      setSelected(e.target.checked
                        ? new Set(rows.filter(r => posted || r.eligible).map(key))
                        : new Set());
                    }} />
                  <span aria-hidden="true"><Check /></span>
                </span>

                {selected.size === 0 ? (
                  <span className="pa-act__idle">
                    Select documents to {posted ? 'unpost' : 'post'}
                    {eligibleCount > 0
                      && <> · {eligibleCount} eligible on this page</>}
                  </span>
                ) : (<>
                  <span className="pa-act__n">
                    <b>{selected.size}</b> selected
                    <em>{wholePeriod
                      ? 'across the whole period, all pages' : 'on this page'}</em>
                  </span>
                  {totals.map(t => (
                    <span className="pa-act__m" key={t.currency}>
                      <i>{t.currency}</i>{money(t.total)}</span>))}
                  {totals.length > 1 && (
                    <span className="pa-act__note">never added together</span>)}
                </>)}

                <span className="pa-sp" />

                {selected.size > 0 && (
                  <button type="button" className="pa-btn pa-btn--ghost"
                    disabled={queueBusy}
                    onClick={() => {
                      setSelected(new Set());
                      setWholePeriod(false);
                      setConfirming(false);
                    }}><Close /> Clear selection</button>)}

                {!wholePeriod && (
                  <button type="button" className="pa-btn"
                    disabled={queueBusy || !manage}
                    onClick={() => void selectAllInPeriod()}>
                    Select all in period</button>)}

                {posted && (
                  <span className="pa-reason">
                    <label htmlFor="pa-reason-i">Unposting reason
                      <em>required</em></label>
                    <input id="pa-reason-i" value={reason} maxLength={REASON_MAX}
                      disabled={queueBusy}
                      placeholder="Why are these being unposted?"
                      aria-describedby="pa-reason-h"
                      aria-invalid={reasonTouched && !reasonValid ? true : undefined}
                      onChange={e => { setReason(e.target.value); setReasonTouched(true); }}
                      onBlur={() => setReasonTouched(true)} />
                    <span id="pa-reason-h" className="pa-reason__h">
                      {reasonTouched && !reasonValid
                        ? <span className="pa-fielderr" role="alert">
                          At least {REASON_MIN} characters.</span>
                        : `${reason.length}/${REASON_MAX}`}
                    </span>
                  </span>)}

                <button type="button"
                  className={'pa-btn ' + (posted ? 'pa-btn--danger' : 'pa-btn--pri')}
                  disabled={!canAct}
                  onClick={() => setConfirming(true)}>
                  {posted ? <><Undo /> Unpost selected</> : 'Post selected'}
                  {selected.size > 0 ? ` (${selected.size})` : ''}
                </button>
              </div>)}

            {rows.length === 0 ? (
              <div className="pa-empty pa-empty--lg">
                <h3>No matching documents</h3>
                <p>Try another document type or date range.</p>
              </div>
            ) : (
              <QueueTable
                rows={rows} selected={selected} errors={errors} posted={posted}
                manage={manage} busy={queueBusy} company={company}
                onToggle={(r, on) => {
                  setConfirming(false);
                  setWholePeriod(false);
                  setSelected(s => {
                    const n = new Set(s);
                    if (on) n.add(key(r)); else n.delete(key(r));
                    return n;
                  });
                }}
                onAllocations={r => setAllocation(r)} />)}

            <div className="pa-pager">
              <button type="button" className="pa-btn"
                disabled={queueBusy || page === 0} onClick={() => void browse(page - 1)}>
                <Left /> Previous</button>
              <span className="pa-pager__n">Page {page + 1}</span>
              <button type="button" className="pa-btn"
                disabled={queueBusy || !more} onClick={() => void browse(page + 1)}>
                Next <Right /></button>
              <span className="pa-sp" />
              <span className="pa-fine">
                Each document posts to its own balanced JV. Paging clears the
                selection.</span>
            </div>
          </section>)}
      </div>

      {/* ---------------------------------------------- confirmations */}
      <ConfirmDialog
        open={confirming && !posted}
        label="Confirm accounting posting"
        title="Post these documents to Accounting?"
        message={'Post the selected documents to Accounting? This will create '
          + 'or update the linked JVs and balances. Automatic accrual, if '
          + 'enabled, includes net costs only.'}
        detail={<BatchDetail rows={selectedRows} />}
        confirmLabel={`Confirm posting (${selected.size})`}
        busy={busy}
        onConfirm={() => void execute()}
        onCancel={() => setConfirming(false)} />

      <ConfirmDialog
        open={confirming && posted}
        label="Confirm accounting posting"
        title="Unpost the selected documents?"
        message={'Only the selected documents and their linked journals will become Pending and leave posted balances. Revenue and creator costs are selected separately. Their existing amounts remain visible until reposting.'}
        detail={<>
          <BatchDetail rows={selectedRows} />
          <p className="pa-modal__reason">
            <span>Reason</span><b>{reasonTrimmed}</b></p>
          <p className="pa-modal__fine">
            Select an individual creator cost row to unpost only that cost.
            Each selected document is processed independently. Payment allocations,
            Accounting locks and accrual dependencies are checked before unposting. Correct the sources, then
            repost the pending documents to replace amounts on the same JVs.
          </p>
        </>}
        confirmLabel={`Confirm unposting (${selected.size})`}
        tone="destructive"
        busy={busy}
        onConfirm={() => void execute()}
        onCancel={() => setConfirming(false)} />


    </div>
  );
}

/* ------------------------------------------------------------------ parts */

/** The platform's blue header, kept — it is the signature the quotation
 *  workspace and Creator search share. What changed is the stacking: the
 *  original spent ~140px on a gradient panel, then a separate white nav
 *  row that repeated the page's own name, then a guidance paragraph,
 *  before the first control. Here the breadcrumb, title, subtitle and both
 *  outbound links occupy one band. */
function PageHeader({ company }: { company: string }) {
  return (
    <header className="pa-bar">
      <div className="pa-bar__t">
        <p className="pa-bar__crumb">
          <span>Finance</span><i aria-hidden="true">/</i>
          <span>Media document posting</span>
        </p>
        <h1>Post to Accounting</h1>
        <p className="pa-bar__sub">
          Review Media documents and manage their Accounting journals.</p>
      </div>
      <nav className="pa-bar__n" aria-label="Related pages">
        {company && <a className="pa-bar__l" href={`/accounting?company=${company}#mapping`}>
          Posting settings <External /></a>}
        <a className="pa-bar__l" href="/finance">Back to Finance</a>
      </nav>
    </header>);
}

/** Before the first browse there is nothing to show, so the page explains
 *  itself instead of leaving a thin grey note above an empty screen. This
 *  is also where the guidance paragraph now lives: it is advice for someone
 *  who has not browsed yet, and noise for someone who does this daily.
 *  (CHANGES.md §B11.) */
function ZeroState({ posted }: { posted: boolean }) {
  return (
    <div className="pa-zero">
      {/* the documented status string is preserved for the live region */}
      <p className="pa-sr" role="status">Choose a document type and browse.</p>
      <div className="pa-zero__h">
        <h2>Choose a period and browse</h2>
        <p>
          Browse {posted ? 'posted' : 'unposted'} documents, select them and
          post once. Each document creates its own balanced JV. Unpost before
          changing a posted document; reposting retains its JV number.
        </p>
      </div>
      <ol className="pa-zero__steps">
        <li><b>1</b><span>Pick the document type and the period, then
          <em> Browse</em>.</span></li>
        <li><b>2</b><span>Check what is waiting, what it is worth and what is
          blocked.</span></li>
        <li><b>3</b><span>Select and post. One balanced journal per document,
          confirmed before anything is written.</span></li>
      </ol>
    </div>);
}

/** What the batch is, in the confirmation, so nobody posts blind. */
function BatchDetail({ rows }: { rows: Row[] }) {
  const totals = totalsByCurrency(rows);
  return (
    <ul className="pa-modal__list">
      <li><span>Documents</span><b>{rows.length}</b></li>
      {totals.map(t => (
        <li key={t.currency}>
          <span>{t.currency} total</span>
          <b>{money(t.total)}</b>
        </li>))}
      <li><span>Journals</span><b>one per document</b></li>
    </ul>);
}

/** The result of the last action, stated once, where it can be seen.
 *  Today this is a grey sentence of body text floating between two cards —
 *  "1 posted to Accounting. 1 failed." reads like a caption rather than the
 *  outcome of a financial write. */
function ResultBanner({ feedback, running, quiet, unposting }: {
  feedback: Feedback;
  running: { done: number; total: number } | null;
  quiet?: boolean;
  unposting?: boolean;
}) {
  if (running) {
    return (
      <p className="pa-note pa-note--busy" role="status" aria-live="polite">
        <Spin />
        <span>{unposting ? 'Unposting' : 'Posting'} {running.done} of {running.total}… Each document is sent
          on its own. Keep this page open until the batch finishes.</span>
      </p>);
  }

  if (feedback.kind === 'result') {
    const { posted, failed, wasUnpost } = feedback;
    const verb = wasUnpost ? (posted > 0 ? 'unposted; their linked JVs are pending' : 'unposted') : 'posted to Accounting';
    const tone = failed === 0 ? 'ok' : posted === 0 ? 'bad' : 'warn';
    return (
      <p className={`pa-note pa-note--${tone}`} role="status" aria-live="polite">
        {failed === 0 ? <Ok /> : <Warn />}
        <span>
          <b>{posted} {verb}. {failed} failed.</b>
          {failed > 0 && (
            <> {failed === 1 ? 'The document that failed is' : 'The documents that failed are'}
              {' '}still selected below with the reason on the row. Fix the
              cause and {wasUnpost ? 'unpost' : 'post'} again, or browse to refresh.</>)}
        </span>
      </p>);
  }

  if (feedback.kind === 'error') {
    return (
      <p className="pa-note pa-note--bad" role="alert">
        <Warn /> <span>{feedback.text}</span></p>);
  }

  if (quiet) {
    return <p className="pa-sr" role="status" aria-live="polite">
      {feedback.text}</p>;
  }
  return (
    <p className={'pa-note pa-note--' + (feedback.kind === 'idle' ? 'quiet' : 'info')}
      role="status" aria-live="polite">
      <Info /> <span>{feedback.text}</span></p>);
}
