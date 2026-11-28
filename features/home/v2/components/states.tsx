import Link from "next/link";
/* ==========================================================================
   Page-level states.

   The rule that shapes all of them: a failed request must never look like
   "all clear". An error says the figure is unknown, not that it is zero,
   and it never borrows the quiet styling of an empty-but-healthy state.
   ========================================================================== */
import React from 'react';
import { Lock, Refresh, Warn } from './icons';

/** Skeletons reserve the real geometry, so nothing jumps when data lands. */
export function HomeSkeleton() {
  return (
    <div className="thw-skel" aria-busy="true" aria-live="polite">
      <span className="thw-sr">Loading your workspace…</span>
      <div className="thw-skel__focus" />
      <div className="thw-skel__bal"><span /><span /></div>
      <div className="thw-skel__strip">
        {[0, 1, 2, 3].map(i => <span key={i} />)}
      </div>
      <div className="thw-skel__main">
        <div className="thw-skel__card">
          {[0, 1, 2, 3].map(i => <span key={i} />)}
        </div>
        <div className="thw-skel__side">
          <div className="thw-skel__card">{[0, 1, 2].map(i => <span key={i} />)}</div>
          <div className="thw-skel__card">{[0, 1].map(i => <span key={i} />)}</div>
        </div>
      </div>
    </div>);
}

export function HomeLoadError({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="thw-fail" role="alert">
      <span className="thw-fail__i" aria-hidden="true"><Warn size={22} /></span>
      <h2>Your workspace could not be loaded</h2>
      <p>
        No figures are available for this page right now. This is not the
        same as having nothing outstanding — the position is unknown.
      </p>
      {onRetry && (
        <button type="button" className="thw-btn thw-btn--pri" onClick={onRetry}>
          <Refresh /> Try again</button>)}
      <p className="thw-fail__alt">
        You can still open <Link href="/dashboard">executive finance</Link>,{' '}
        <Link href="/campaigns">campaigns</Link> or <Link href="/billing">billing</Link>{' '}
        directly.
      </p>
    </div>);
}

export function HomeRestricted() {
  return (
    <div className="thw-fail" role="status">
      <span className="thw-fail__i" aria-hidden="true"><Lock size={20} /></span>
      <h2>You do not have access to this workspace</h2>
      <p>
        Home shows finance figures across campaigns, which your permissions
        do not currently include. Ask an administrator if you need them.
      </p>
      <p className="thw-fail__alt">
        Destinations you can still reach appear in the main navigation.
      </p>
    </div>);
}

/** A genuinely empty workspace — zeros are real data, so this is calm and
 *  does not look like a failure. */
export function HomeEmptyWorkspace({ greetingName }: { greetingName: string }) {
  return (
    <div className="thw-blank">
      <h2>Nothing is running yet, {greetingName}</h2>
      <p>
        There are no campaigns, vendors or invoices in this workspace, so
        every figure below is a true zero rather than a missing value.
      </p>
      <div className="thw-blank__a">
        <Link className="thw-btn thw-btn--pri" href="/campaigns">Go to campaigns</Link>
        <Link className="thw-btn" href="/clients">Add a client</Link>
        <Link className="thw-btn" href="/discovery/search">Find creators</Link>
      </div>
    </div>);
}
