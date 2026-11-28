import Link from "next/link";
/* ==========================================================================
   DailyFocus — the signature moment.

   A saturated Thinkway-blue field, asymmetric against the two balance
   cards beside it. It carries: an understated greeting, one data-backed
   headline, the exact figure behind it, why it is being shown, one primary
   action and one path to everything else.

   What it does not carry: a giant greeting, a trend, a sparkline, a
   percentage change, a freshness dot, or a claim that the business is
   healthy because a finance queue is empty.

   The motif is hairline geometry bleeding off the trailing edge. It encodes
   nothing and appears nowhere else on the page.
   ========================================================================== */
import React from 'react';
import type { Focus } from '../home-data';
import { amount } from '../format';
import { ArrowRight, Check, FocusMotif } from './icons';

export function DailyFocus({
  greetingName, focus, currency, alertCount,
}: {
  greetingName: string;
  focus: Focus;
  currency: string;
  alertCount: number;
}) {
  const clear = focus.reason === 'clear' && alertCount === 0;
  return (
    <section className={'thw-focus' + (clear ? ' is-clear' : '')}
      aria-labelledby="thw-focus-h">
      <FocusMotif />

      <p className="thw-focus__greet">
        {/* understated: a line of text, not a headline */}
        Good day, {greetingName}
      </p>

      <h2 className="thw-focus__h" id="thw-focus-h">
        {clear && <span className="thw-focus__tick" aria-hidden="true"><Check /></span>}
        {focus.headline}
      </h2>

      {focus.value != null && (
        <p className="thw-focus__v">
          <span className="thw-focus__ccy">{currency}</span>
          <b>{amount(focus.value)}</b>
        </p>)}

      <p className="thw-focus__why">{focus.because}</p>

      <div className="thw-focus__a">
        {focus.action && (
          <Link className="thw-btn thw-btn--onblue" href={focus.action.href}>
            {focus.action.label} <ArrowRight /></Link>)}
        <Link className="thw-link thw-link--onblue" href={focus.secondary.href}>
          {focus.secondary.label}
          {alertCount > 0 && <span className="thw-focus__n">{alertCount}</span>}
        </Link>
      </div>
    </section>
  );
}
