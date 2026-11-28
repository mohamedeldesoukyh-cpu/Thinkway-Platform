import Link from "next/link";
/* ==========================================================================
   TopVendors — assigned creators, ranked by available follower data.

   Deliberately NOT called "by reach". Follower count is not measured reach
   and this is not a performance ranking; the subtitle says so, because the
   existing "by reach" wording implies something the data does not support.
   ========================================================================== */
import React from 'react';
import type { HomeDashboardSnapshot } from '../types';
import { compactCount, documentNumber, route } from '../format';
import { ArrowRight } from './icons';

const tone = (i: number) => `k${(i % 3) + 1}`;

export function TopVendors({ snapshot: s }: { snapshot: HomeDashboardSnapshot }) {
  const rows = s.top_vendors;
  return (
    <section className="thw-card" id="vendors" aria-labelledby="thw-ven-h">
      <div className="thw-card__h">
        <h3 id="thw-ven-h">Assigned creators</h3>
        <span className="thw-card__s">Ranked by available follower data</span>
        <span className="thw-sp" />
        <Link className="thw-link" href="/vendors">All vendors <ArrowRight /></Link>
      </div>

      {rows.length === 0 ? (
        <div className="thw-empty">
          <p><b>No vendors yet.</b></p>
          <p>Assigned creators appear here once campaigns have assignments.</p>
        </div>
      ) : (
        <ul className="thw-rows">
          {rows.map((v, i) => (
            <li key={v.id}>
              <Link href={route.vendor(v.id)} className="thw-row">
                <span className={`thw-av ${tone(i)}`} aria-hidden="true">
                  {v.initials}</span>
                <span className="thw-row__t">
                  <b>{v.display_name}</b>
                  <span>
                    {documentNumber(v.document_number)} · {v.platform}
                    {v.country_label ? ` · ${v.country_label}` : ''}
                  </span>
                </span>
                <span className="thw-row__v">
                  <b>{compactCount(v.follower_count)}</b>
                  <u>followers</u>
                </span>
                <ArrowRight />
              </Link>
            </li>))}
        </ul>)}

      {rows.length > 0 && (
        <p className="thw-card__f">
          Follower counts come from available profile data. They are not
          measured reach and not a performance ranking.
        </p>)}
    </section>
  );
}
