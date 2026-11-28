import Link from "next/link";
/* ==========================================================================
   AttentionQueue — the grouped actionable queue.

   Three things the reference gets wrong and this fixes:

   1. A group row is labelled with the FIRST alert's title, so a category
      of three reads as one campaign's name. Here a multi-alert group is
      labelled with the category and a category-level summary, and the
      individual alerts are one disclosure away — each keeping its own href.

   2. Every group's summed amount sits under one column called "Exposure".
      A PO amount can be remaining headroom and a profitability amount can
      be gross profit, so that label is wrong for two of the five groups.
      Each group now states what its own figure means, and there is no
      grand total anywhere.

   3. Severity is carried only by colour. Here it is a word.

   The category filters are NEW presentation behaviour: they narrow the
   already-loaded array, they never refetch, and they have their own
   no-results state. Flagged in the functionality matrix as proposed.
   ========================================================================== */
import React, { useMemo, useState } from 'react';
import type { AlertGroup, HomeDashboardSnapshot } from '../types';
import { AMOUNT_MEANING, GROUP_FILTER_LABEL, GROUP_ORDER } from '../types';
import { buildQueue, filterCounts, filterQueue } from '../home-data';
import { money } from '../format';
import { ArrowRight, Chevron, Warn } from './icons';

const SEVERITY_LABEL: Record<'danger' | 'warning' | 'info', string> = {
  danger: 'Urgent', warning: 'Needs action', info: 'For information',
};

export function AttentionQueue({ snapshot: s }: { snapshot: HomeDashboardSnapshot }) {
  const currency = s.currency_code;
  const [filter, setFilter] = useState<AlertGroup | 'all'>('all');
  const [open, setOpen] = useState<Set<AlertGroup>>(new Set());

  const queue = useMemo(() => buildQueue(s), [s]);
  const counts = useMemo(() => filterCounts(s), [s]);
  const shown = filterQueue(queue, filter);
  const total = counts.all;

  const toggle = (g: AlertGroup) => setOpen(prev => {
    const next = new Set(prev);
    if (next.has(g)) next.delete(g); else next.add(g);
    return next;
  });

  return (
    <section className="thw-card" id="attention" aria-labelledby="thw-q-h">
      <div className="thw-card__h">
        <h3 id="thw-q-h">Needs attention</h3>
        <span className="thw-card__s">
          {total} open signal{total === 1 ? '' : 's'} · grouped by category
        </span>
        <span className="thw-sp" />
        <Link className="thw-link" href="/dashboard">All alerts <ArrowRight /></Link>
      </div>

      {total > 0 && (
        <div className="thw-chips" role="group" aria-label="Filter by category">
          <button type="button"
            className={'thw-chip' + (filter === 'all' ? ' is-on' : '')}
            aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
            All <i>{counts.all}</i>
          </button>
          {GROUP_ORDER.map(g => (
            <button type="button" key={g}
              className={'thw-chip' + (filter === g ? ' is-on' : '')}
              aria-pressed={filter === g} onClick={() => setFilter(g)}>
              {GROUP_FILTER_LABEL[g]} <i>{counts[g]}</i>
            </button>))}
        </div>)}

      {total === 0 ? (
        <div className="thw-empty">
          <p><b>No open finance alerts.</b></p>
          <p>This covers collections, billing, vendors, purchase orders and
            profitability. Other workspaces are not included in this check.</p>
        </div>
      ) : shown.length === 0 ? (
        <div className="thw-empty">
          <p><b>No {GROUP_FILTER_LABEL[filter as AlertGroup]} signals.</b></p>
          <p>The other categories still have {total} open.</p>
          <button type="button" className="thw-btn" onClick={() => setFilter('all')}>
            Show all categories</button>
        </div>
      ) : (
        <ul className="thw-q">
          {shown.map(g => {
            const isOpen = open.has(g.group);
            const many = g.count > 1;
            return (
              <li className={`thw-q__g sev-${g.severity}`} key={g.group}>
                <div className="thw-q__r">
                  <span className="thw-q__sev">
                    {/* a word, not just a colour */}
                    <span className="thw-q__dot" aria-hidden="true" />
                    {SEVERITY_LABEL[g.severity]}
                  </span>

                  <span className="thw-q__t">
                    <b>{g.label}</b>
                    <span className="thw-q__n">{g.count}</span>
                    <span className="thw-q__d">{g.summary}</span>
                  </span>

                  <span className="thw-q__amt">
                    {g.total == null ? (
                      <span className="thw-q__none">{g.group === "po" ? "See individual PO amounts" : "No amount"}</span>
                    ) : (<>
                      <b>{money(g.total, currency)}</b>
                      {/* what THIS group's figure means */}
                      <u>{AMOUNT_MEANING[g.group]}</u>
                    </>)}
                  </span>

                  <span className="thw-q__a">
                    {(many || g.group === "po") && (
                      <button type="button" className="thw-btn thw-btn--sm"
                        aria-expanded={isOpen}
                        aria-controls={`thw-q-${g.group}`}
                        onClick={() => toggle(g.group)}>
                        {isOpen ? 'Hide' : 'Show'} {g.count}
                        <Chevron className={isOpen ? 'is-up' : undefined} />
                      </button>)}
                    <Link className="thw-btn thw-btn--sm thw-btn--pri" href={g.href}>
                      {many ? 'Open category' : 'Review'}</Link>
                  </span>
                </div>

                {isOpen && (
                  <ul className="thw-q__items" id={`thw-q-${g.group}`}>
                    {g.items.map(item => (
                      <li key={item.id}>
                        {/* each alert keeps its own href */}
                        <Link href={item.href}>
                          <span className="thw-q__it">
                            <b>{item.title}</b>
                            <span>{item.description}</span>
                          </span>
                          {typeof item.amount === 'number' && (
                            <span className="thw-q__iv">
                              {money(item.amount, currency)}</span>)}
                          <ArrowRight />
                        </Link>
                      </li>))}
                  </ul>)}
              </li>);
          })}
        </ul>)}

      {total > 0 && (
        <p className="thw-q__foot">
          <Warn />
          <span>
            Figures are per category and measure different things, so they
            are not added together. Overdue invoices are also counted inside
            unpaid client invoices above.
          </span>
        </p>)}
    </section>
  );
}
