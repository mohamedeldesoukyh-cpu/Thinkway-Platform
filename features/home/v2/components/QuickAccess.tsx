import Link from "next/link";
/* ==========================================================================
   QuickAccess.

   The reference ships four shortcuts. The brief asks for nine where routes
   and permissions support them, so the list is extended with destinations
   that already exist and observed elsewhere in the reference. Each entry
   takes an optional `allowed` flag: hidden controls are not access control,
   so the real gate stays on the server — this only avoids offering a link
   the user cannot follow.

   Common destinations are prominent; the rest are quiet.
   ========================================================================== */
import React from 'react';
import { ArrowRight } from './icons';

export interface QuickLink {
  href: string;
  label: string;
  hint: string;
  primary?: boolean;
  /** server-resolved. Undefined means "no restriction known". */
  allowed?: boolean;
}

/** Routes confirmed in the source reference. */
export const QUICK_LINKS: QuickLink[] = [
  { href: '/dashboard', label: 'Finance', hint: 'KPIs, alerts, billing', primary: true },
  { href: '/campaigns', label: 'Campaigns', hint: 'Plans, IO, performance', primary: true },
  { href: '/billing', label: 'Billing', hint: 'Issue and track invoices', primary: true },
  { href: '/collections', label: 'Collections', hint: 'Chase unpaid balances', primary: true },
  { href: '/clients', label: 'Clients', hint: 'Accounts, legal, brands' },
  { href: '/vendors', label: 'Vendors', hint: 'Creators, payouts, stats' },
  { href: '/discovery/search', label: 'Discovery', hint: 'Find and shortlist creators' },
  { href: '/studio', label: 'Studio', hint: 'Content and production' },
  { href: '/reports/overview', label: 'Reports', hint: 'Overview and exports' },
];

export function QuickAccess({ links = QUICK_LINKS, currency }: {
  links?: QuickLink[];
  currency: string;
}) {
  const visible = links.filter(l => l.allowed !== false);
  const primary = visible.filter(l => l.primary);
  const secondary = visible.filter(l => !l.primary);

  const href = (l: QuickLink) =>
    (l.href === '/reports/overview'
      ? `/reports/overview?currency=${encodeURIComponent(currency)}`
      : l.href);

  return (
    <section className="thw-card" id="quick-access" aria-labelledby="thw-qa-h">
      <div className="thw-card__h">
        <h3 id="thw-qa-h">Quick access</h3>
      </div>

      <div className="thw-qa">
        {primary.map(l => (
          <Link key={l.href} href={href(l)} className="thw-qa__p">
            <b>{l.label}</b>
            <span>{l.hint}</span>
            <ArrowRight />
          </Link>))}
      </div>

      <div className="thw-qa__s">
        {secondary.map(l => (
          <Link key={l.href} href={href(l)} className="thw-qa__l">{l.label}</Link>))}
      </div>
    </section>
  );
}
