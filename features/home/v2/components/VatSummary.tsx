import Link from "next/link";
/* ==========================================================================
   VatSummary — balances per tax country and currency.

   Compact but visible, and never allowed to push the day's actions below
   the fold: the current balances are a short row, and the monthly ledger
   is a disclosure.

   Rules held here:
     · countries and currencies stay separate; there is no combined payable
     · no filing deadline is shown, because the contract has none
     · "failed", "no records" and "no access" are three different states,
       which the current null-on-catch cannot distinguish — the component
       takes an explicit status and the README flags what integration owes
   ========================================================================== */
import React from 'react';
import type { VatLedger, VatStatus } from '../types';
import { accumulatedVatMonths, latestVatBalances } from '../home-data';
import { amount, monthLabel, route } from '../format';
import { ArrowRight, Chevron, Lock, Spin, Warn } from './icons';

export function VatSummary({ data, status, onRetry }: {
  data: VatLedger | null;
  status: VatStatus;
  onRetry?: () => void;
}) {
  const header = (
    <div className="thw-card__h">
      <h3 id="thw-v-h">Accumulated VAT</h3>
      <span className="thw-card__s">After credits and tax payments</span>
      <span className="thw-sp" />
      <Link className="thw-link" href="/finance/vat">
        VAT statement <ArrowRight /></Link>
    </div>);

  if (status === 'loading') {
    return (
      <section className="thw-card" id="vat" aria-labelledby="thw-v-h">
        {header}
        <p className="thw-loading" role="status"><Spin /> Loading VAT…</p>
      </section>);
  }

  if (status === 'forbidden') {
    return (
      <section className="thw-card" id="vat" aria-labelledby="thw-v-h">
        {header}
        <div className="thw-empty">
          <p><Lock /> <b>No access to VAT records.</b></p>
          <p>Your permissions do not include the VAT ledger. Everything else
            on this page is unaffected.</p>
        </div>
      </section>);
  }

  if (status === 'error') {
    return (
      <section className="thw-card" id="vat" aria-labelledby="thw-v-h">
        {header}
        {/* a failed request must never look like "all clear" */}
        <div className="thw-note thw-note--bad" role="alert">
          <Warn />
          <span>
            <b>VAT could not be loaded.</b> This is not the same as having no
            VAT to pay — the balance is unknown. The rest of this page loaded
            normally.
          </span>
          {onRetry && (
            <button type="button" className="thw-btn thw-btn--sm"
              onClick={onRetry}>Retry</button>)}
        </div>
      </section>);
  }

  const rows = data ? accumulatedVatMonths(data) : [];
  const latest = latestVatBalances(rows);

  return (
    <section className="thw-card" id="vat" aria-labelledby="thw-v-h">
      {header}

      {rows.length === 0 ? (
        <div className="thw-empty">
          <p><b>No confirmed VAT records yet.</b></p>
          <p>Zero records is a real result — it is not a failed load.</p>
        </div>
      ) : (<>
        <ul className="thw-vat">
          {latest.map(row => (
            <li key={`${row.country}|${row.currency}`}>
              <span className="thw-vat__k">
                {row.country} · {row.currency}
                <u>through {monthLabel(row.period)}</u>
              </span>
              <span className="thw-vat__v">
                <span className="thw-vat__ccy">{row.currency}</span>
                <b>{amount(row.payable)}</b>
              </span>
              <span className={'thw-tag '
                + (row.payable > 0 ? 'thw-tag--warn' : 'thw-tag--ok')}>
                {row.payable > 0 ? 'Needs to be paid' : 'No payment due'}
              </span>
              {row.credit > 0 && (
                <span className="thw-vat__c">
                  Credit carried forward: {row.currency} {amount(row.credit)}
                </span>)}
            </li>))}
        </ul>

        <p className="thw-card__f">
          Each tax country and currency is tracked separately and never
          combined into one payable.
        </p>

        <details className="thw-vat__hist">
          <summary>
            Monthly breakdown · {rows.length} period{rows.length === 1 ? '' : 's'}
            <Chevron />
          </summary>
          <div className="thw-vat__histb">
            <p className="thw-card__f">
              Accumulated balance = previous balance + monthly VAT − tax paid.
            </p>
            <div className="thw-vat__scroll">
              <table className="thw-vat__t">
                <thead>
                  <tr>
                    <th scope="col">Period</th>
                    <th scope="col" className="thw-num">Monthly VAT</th>
                    <th scope="col" className="thw-num">Tax paid</th>
                    <th scope="col" className="thw-num">Accumulated</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(row => (
                    <tr key={`${row.period}|${row.country}|${row.currency}`}>
                      <th scope="row">
                        <Link href={route.vatPeriod(row.period, row.country, row.currency)}>
                          {monthLabel(row.period)} · {row.country} · {row.currency}
                        </Link>
                      </th>
                      <td className="thw-num">{amount(row.balance)}</td>
                      <td className="thw-num">{amount(row.paid)}</td>
                      <td className="thw-num thw-num--b">{amount(row.accumulated)}</td>
                    </tr>))}
                </tbody>
              </table>
            </div>
          </div>
        </details>
      </>)}
    </section>
  );
}
