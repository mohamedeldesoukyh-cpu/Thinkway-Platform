import Link from "next/link";
/* ==========================================================================
   HomeHeader — the compact workspace header.

   One band, not three. The reference renders a sticky blue serial-navigation
   strip, then a masthead with its own title, subtitle, badge, metric row,
   message band, five action buttons and five jump links. That is four
   stacked pieces of chrome before any content.

   Here: identity and page nav on one line; scope (date · All-time ·
   currency) and the load time on the same line, because scope is the one
   thing a reader must have before they trust a figure. The campaign serial
   navigation keeps its own component via the `serialNavigation` slot — it
   is reused, not replaced by a decorative search box.
   ========================================================================== */
import React, { useEffect, useRef, useState } from 'react';
import { dateLabel, loadedAtLabel } from '../format';
import { Menu } from './icons';
import { ThinkwayLogo } from '@/components/brand/thinkway-logo';
import { ThemeToggle } from '@/components/layout/theme-toggle';

export interface NavItem { href: string; label: string; current?: boolean }

/** Existing destinations only. */
export const HOME_NAV: NavItem[] = [
  { href: '/media', label: 'Home', current: true },
  { href: '/explore', label: 'Explore' },
  { href: '/dashboard', label: 'Finance' },
  { href: '/campaigns', label: 'Campaigns' },
  { href: '/discovery/search', label: 'Discovery' },
  { href: '/billing', label: 'Billing' },
  { href: '/studio', label: 'Studio' },
];

export function HomeHeader({
  currency, now, loadedAt,
  serialNavigation, accountNavigation, sections,
}: {
  currency: string;
  now: Date;
  loadedAt: string;
  serialNavigation?: React.ReactNode;
  accountNavigation?: React.ReactNode;
  sections: Array<{ href: string; label: string; count?: number }>;
}) {
  const [navOpen, setNavOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const header = headerRef.current;
    const root = header?.closest<HTMLElement>('.thw-home');
    if (!header || !root) return;
    const update = () => root.style.setProperty('--thw-header-height', `${header.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  return (
    <header className="thw-head" ref={headerRef} onKeyDown={e => {
      if (e.key === 'Escape' && navOpen) {
        setNavOpen(false);
        headerRef.current?.querySelector<HTMLButtonElement>('.thw-navtoggle')?.focus();
      }
    }}>
      {serialNavigation && (
        <div className="thw-head__serial">{serialNavigation}</div>)}

      <div className="thw-head__bar">
        <Link className="thw-mark" href="/media" aria-label="Thinkway home">
          <ThinkwayLogo />
        </Link>

        <button type="button" className="thw-navtoggle" onKeyDown={e => { if (e.key === "Escape") setNavOpen(false); }} aria-expanded={navOpen}
          aria-controls="thw-nav" onClick={() => setNavOpen(v => !v)}>
          <Menu /> Menu
        </button>

        <nav id="thw-nav" className={'thw-nav' + (navOpen ? ' is-open' : '')}
          aria-label="Workspaces">
          {HOME_NAV.map(item => (
            <Link key={item.href} href={item.href} className="thw-nav__l"
              /* a navigation link, not a tab: aria-current, not role=tab */
              aria-current={item.current ? 'page' : undefined}>
              {item.label}</Link>))}
        </nav>

        <span className="thw-sp" />

        <ThemeToggle />
        <div className="thw-user">{accountNavigation}</div>
      </div>

      {/* scope: what these figures cover. Not a date filter — the data is
          all-time and there is no period contract behind it, so offering a
          month picker here would be a lie. */}
      <div className="thw-scope">
        <span className="thw-scope__i">{dateLabel(now)}</span>
        <span className="thw-scope__sep" aria-hidden="true" />
        <span className="thw-scope__i"><b>All-time</b></span>
        <span className="thw-scope__sep" aria-hidden="true" />
        <span className="thw-scope__i">Amounts in <b>{currency}</b></span>
        {/* what the page actually knows. Not "Live", not a green dot. */}
        <span className="thw-scope__loaded">{loadedAtLabel(loadedAt)}</span>

        {/* section navigation shares this row rather than taking a fourth
            band of chrome before any content */}
        <nav className="thw-jump" aria-label="Sections on this page">
          {sections.map(s => (
            <Link key={s.href} href={s.href} className="thw-jump__l">
              {s.label}
              {typeof s.count === 'number' && (
                <span className="thw-jump__n">{s.count}</span>)}
            </Link>))}
        </nav>
      </div>
    </header>
  );
}
