import Link from "next/link";
/* ==========================================================================
   RecentCampaigns — up to five, each in its own currency.

   The currency code travels with every figure because these records do not
   share one. Nothing on this list is totalled, for the same reason.
   ========================================================================== */
import React from 'react';
import type { HomeDashboardSnapshot } from '../types';
import { documentNumber, money, percent, route } from '../format';
import { ArrowRight } from './icons';

const tone = (i: number) => `k${(i % 3) + 1}`;

export function RecentCampaigns({ snapshot: s }: { snapshot: HomeDashboardSnapshot }) {
  const rows = s.recent_campaigns.slice(0, 5);
  return (
    <section className="thw-card" id="campaigns" aria-labelledby="thw-c-h">
      <div className="thw-card__h">
        <h3 id="thw-c-h">Recent campaigns</h3>
        <span className="thw-card__s">Went-live revenue · each in its own
          currency</span>
        <span className="thw-sp" />
        <Link className="thw-link" href="/campaigns">All campaigns <ArrowRight /></Link>
      </div>

      {rows.length === 0 ? (
        <div className="thw-empty">
          <p><b>No campaigns yet.</b></p>
          <p>Campaigns appear here once they exist in the workspace.</p>
          <Link className="thw-btn" href="/campaigns">Go to campaigns</Link>
        </div>
      ) : (
        <ul className="thw-rows">
          {rows.map((c, i) => (
            <li key={c.id}>
              <Link href={route.campaign(c.id)} className="thw-row">
                <span className={`thw-av ${tone(i)}`} aria-hidden="true">
                  {c.client_initials}</span>
                <span className="thw-row__t">
                  {/* the full name, wrapping rather than truncating, so the
                      accessible name is never clipped */}
                  <b>{c.name}</b>
                  <span>{documentNumber(c.document_number)} · {c.status_label}</span>
                </span>
                <span className="thw-row__v">
                  <b>{money(c.revenue, c.currency_code)}</b>
                  <u className={c.margin_percent < 0 ? 'is-neg' : undefined}>
                    {percent(c.margin_percent)} margin</u>
                </span>
                <ArrowRight />
              </Link>
            </li>))}
        </ul>)}

      {rows.length > 0 && (
        <p className="thw-card__f">
          Each campaign uses its own invoice currency. These figures are not
          added together.
        </p>)}
    </section>
  );
}
