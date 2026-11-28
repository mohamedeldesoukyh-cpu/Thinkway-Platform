import Link from "next/link";
/* ==========================================================================
   OperationsSummary — PO/budget, active campaigns, approved pipeline.

   The PO meter is capped at 100% because a bar cannot usefully show 120%,
   but the exact over-limit text survives the cap and says the real number.
   The meter has a textual equivalent, so it is never the only carrier.
   ========================================================================== */
import React from 'react';
import type { HomeDashboardSnapshot } from '../types';
import { isPoOverLimit, poHeadroom, poOverBy } from '../home-data';
import { money } from '../format';
import { ArrowRight, Warn } from './icons';

export function OperationsSummary({ snapshot: s }: { snapshot: HomeDashboardSnapshot }) {
  const currency = s.currency_code;
  const over = isPoOverLimit(s);
  const headroom = poHeadroom(s);
  const excess = poOverBy(s);
  const meter = Math.max(0, Math.min(100, s.po_consumed_percent));

  return (
    <section className="thw-card" id="operations" aria-labelledby="thw-o-h">
      <div className="thw-card__h">
        <h3 id="thw-o-h">Operations</h3>
        <span className="thw-sp" />
        <Link className="thw-link" href="/finance/po-tracker">
          PO tracker <ArrowRight /></Link>
      </div>

      <div className="thw-op">
        {/* ---- PO / budget ---- */}
        <article className="thw-op__i">
          <h4>PO / budget used</h4>
          <p className="thw-op__v">
            <b>{s.po_consumed_percent}%</b>
            {over && <span className="thw-tag thw-tag--warn">Over limit</span>}
          </p>
          <div className="thw-meter" role="img"
            /* the textual equivalent, so the bar is never the only source */
            aria-label={`${s.po_consumed_percent}% of the purchase order value `
              + `is committed. ${money(s.po_consumed, currency)} used of `
              + `${money(s.po_total, currency)}.`}>
            <span className={'thw-meter__f' + (over ? ' is-over' : '')}
              style={{ inlineSize: `${meter}%` }} />
          </div>
          <p className="thw-op__d">
            {money(s.po_consumed, currency)} used of {money(s.po_total, currency)}
            {/* exact over-limit wording, preserved even though the bar caps */}
            {over
              ? <> · <b className="is-warn">{money(excess, currency)} over the
                PO value</b></>
              : <> · {money(headroom, currency)} remaining</>}
          </p>
          {s.missing_po > 0 && (
            <p className="thw-op__d">
              {s.missing_po} campaign{s.missing_po === 1 ? '' : 's'} have no
              header PO; campaign budgets are used.
            </p>)}
        </article>

        {/* ---- active campaigns ---- */}
        <article className="thw-op__i">
          <h4>Active campaigns</h4>
          <p className="thw-op__v"><b>{s.active_campaigns}</b></p>
          <p className="thw-op__d">
            {s.assignments_count} assignments · {s.active_vendors} assigned
            vendors across non-cancelled campaigns.
          </p>
          <Link className="thw-link" href="/campaigns">View all <ArrowRight /></Link>
        </article>

        {/* ---- approved pipeline ---- */}
        <article className="thw-op__i">
          <h4>Approved pipeline</h4>
          <p className="thw-op__v"><b>{money(s.pipeline_revenue, currency)}</b></p>
          <p className="thw-op__d">
            {s.pipeline_campaigns} campaigns · approved client IOs not yet
            live · before VAT.
          </p>
          <p className="thw-op__n">
            <Warn />
            <span>Approval-based pipeline is a different scope from all
              not-yet-live campaign value.</span>
          </p>
          <Link className="thw-link" href="/dashboard#pipeline">
            View details <ArrowRight /></Link>
        </article>
      </div>
    </section>
  );
}
