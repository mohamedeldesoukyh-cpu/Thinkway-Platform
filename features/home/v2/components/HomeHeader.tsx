import Link from "next/link";
import React, { useEffect, useRef } from 'react';
import { dateLabel, loadedAtLabel } from '../format';

export function HomeHeader({
  currency, now, loadedAt,
  serialNavigation, sections,
}: {
  currency: string;
  now: Date;
  loadedAt: string;
  serialNavigation?: React.ReactNode;
  sections: Array<{ href: string; label: string; count?: number }>;
}) {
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
    <header className="thw-head" ref={headerRef}>
      {serialNavigation && (
        <div className="thw-head__serial">{serialNavigation}</div>)}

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
