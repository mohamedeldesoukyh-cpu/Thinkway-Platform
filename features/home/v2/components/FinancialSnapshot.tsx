import Link from "next/link";
/* ==========================================================================
   FinancialSnapshot — all six existing metrics, with a hierarchy.

   Two action-linked balance cards sit beside the focus panel, because they
   are the two a person can act on. The four performance metrics run
   underneath as a ruled strip.

   Every metric keeps its financial basis: a subtitle in the strip, and a
   fuller definition behind MetricDetails. Nothing is invented — no trend,
   no comparison, no target, no arrow.

   Overdue is shown inside the unpaid-invoices card as a subset, with the
   relationship stated, because the two must never be read as additive.
   ========================================================================== */
import React from 'react';
import type { HomeDashboardSnapshot } from '../types';
import { actualCost } from '../home-data';
import { amount, money, percent, route } from '../format';
import { MetricDetails, type MetricDefinition } from './MetricDetails';
import { ArrowRight } from './icons';

export const METRIC_DEFINITIONS: MetricDefinition[] = [
  {
    key: 'total_revenue', label: 'Went-live revenue',
    basis: 'Published activity through today · before VAT',
    detail: 'Revenue allocated to posts marked posted, published, live or '
      + 'verified, with a live date through today. A schedule, an invoice or '
      + 'a payment alone does not make revenue went-live.',
  },
  {
    key: 'actual_cost', label: 'Actual cost',
    basis: 'Costs matching went-live activity · before VAT',
    detail: 'Derived as went-live revenue minus actual gross profit, which '
      + 'is how the present renderer computes it.',
  },
  {
    key: 'gross_profit', label: 'Actual gross profit',
    basis: 'Actual revenue − actual cost · before revenue share',
    detail: 'Revenue share is applied after this figure.',
  },
  {
    key: 'margin_percent', label: 'Gross margin',
    basis: 'Actual gross profit ÷ actual revenue',
    detail: 'Actual gross profit divided by went-live revenue.',
  },
  {
    key: 'unbilled', label: 'Unbilled revenue',
    basis: 'Went-live revenue less invoiced revenue · before VAT',
    detail: 'Calculated per campaign. This revenue has already gone live. '
      + 'It is not the same as “Not yet live (Acc.)” in Reports Overview, '
      + 'which is total campaign value minus went-live value.',
  },
  {
    key: 'outstanding_revenue', label: 'Unpaid client invoices',
    basis: 'Issued invoices less payments · including VAT',
    detail: 'Overdue invoices are a subset of this figure, also including '
      + 'VAT. The two are never added together.',
  },
];

/** The two pieces sit in different places in the layout — the balances
 *  beside the focus panel, the strip beneath the band — so the component
 *  renders one or the other rather than forcing a wrapper that would break
 *  the band's grid. */
export function FinancialSnapshot(
  { snapshot: s, part = 'both' }:
  { snapshot: HomeDashboardSnapshot; part?: 'balances' | 'strip' | 'both' },
) {
  const currency = s.currency_code;
  const cost = actualCost(s);

  const strip = [
    { def: METRIC_DEFINITIONS[0]!, value: money(s.total_revenue, currency) },
    { def: METRIC_DEFINITIONS[1]!, value: money(cost, currency) },
    { def: METRIC_DEFINITIONS[2]!, value: money(s.gross_profit, currency) },
    { def: METRIC_DEFINITIONS[3]!, value: percent(s.margin_percent) },
  ];

  return (
    <>
      {/* ---- the two balance cards, beside the focus panel ---- */}
      {part !== 'strip' && (
      <div className="thw-balances">
        <article className="thw-bal" aria-labelledby="thw-bal-unbilled">
          <h3 id="thw-bal-unbilled">Unbilled revenue</h3>
          <p className="thw-bal__v">
            <span className="thw-bal__ccy">{currency}</span>
            <b>{amount(s.unbilled)}</b></p>
          <p className="thw-bal__b">{METRIC_DEFINITIONS[4]!.basis}</p>
          <Link className="thw-link" href="/billing">
            Review billing <ArrowRight /></Link>
        </article>

        <article className="thw-bal" aria-labelledby="thw-bal-unpaid">
          <h3 id="thw-bal-unpaid">Unpaid client invoices</h3>
          <p className="thw-bal__v">
            <span className="thw-bal__ccy">{currency}</span>
            <b>{amount(s.outstanding_revenue)}</b></p>
          <p className="thw-bal__b">{METRIC_DEFINITIONS[5]!.basis}</p>
          {/* a subset, stated as a subset — never added to the figure above */}
          <p className="thw-bal__sub">
            <span className="thw-bal__dot" aria-hidden="true" />
            <span>
              <b>{money(s.overdue.amount, currency)}</b> of this is overdue
              {' '}({s.overdue.count} invoice{s.overdue.count === 1 ? '' : 's'}).
              {' '}Included in the figure above, not additional to it.
            </span>
          </p>
          <Link className="thw-link" href="/collections">
            Chase collections <ArrowRight /></Link>
        </article>
      </div>)}

      {/* ---- the four performance metrics ---- */}
      {part !== 'balances' && (
      <section className="thw-strip" aria-labelledby="thw-strip-h">
        <div className="thw-strip__h">
          <h3 id="thw-strip-h">Business performance</h3>
          <span className="thw-strip__s">All-time · {currency} · before VAT
            except where stated</span>
          <span className="thw-sp" />
          <MetricDetails definitions={METRIC_DEFINITIONS} />
          <Link className="thw-link" href={route.reports(currency)}>
            Reports Overview <ArrowRight /></Link>
        </div>
        <dl className="thw-strip__g">
          {strip.map(m => (
            <div className="thw-metric" key={m.def.key}>
              <dt>{m.def.label}</dt>
              <dd className="thw-metric__v">{m.value}</dd>
              <dd className="thw-metric__b">{m.def.basis}</dd>
            </div>))}
        </dl>
      </section>)}
    </>
  );
}
