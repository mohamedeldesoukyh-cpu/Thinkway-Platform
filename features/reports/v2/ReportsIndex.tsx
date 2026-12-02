// Inherits the client boundary from ReportsHubView.
import "./reports.css";
import Link from 'next/link';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  Report, ReportsIndexProps,
} from './types';
import { AREA_LABEL, AREA_ORDER, FORMAT_LABEL } from './types';
import {
  EMPTY_FILTERS, areaCounts, catalogueSummary, favourites, filterReports,
  groupByArea, matchReason, matchesView, type Filters, type MatchReason,
} from './select';
import {
  ArrowRight, Check, Close, Copy, Download, Gear, Lock, Screen, Search,
  Star, Users, Warn,
} from './components/icons';

export function ReportsIndex(props: ReportsIndexProps & {
  theme?: 'light' | 'dark';
}) {
  const { reports, savedViews, status } = props;
  const [localFilters, setLocalFilters] = useState<Filters>(EMPTY_FILTERS);
  const filters = useMemo(() => ({ ...localFilters, favouritesOnly: props.favouritesOnly ?? localFilters.favouritesOnly }), [localFilters, props.favouritesOnly]);
  const setFilters = (value: Filters | ((current: Filters) => Filters)) => {
    const next = typeof value === 'function' ? value(filters) : value;
    setLocalFilters(next);
    if (next.favouritesOnly !== filters.favouritesOnly) props.onFavouritesOnly?.(next.favouritesOnly);
    setActive(0);
  };
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const searchRef = useRef<HTMLInputElement>(null);


  const withFav = useMemo(() => reports.map(r =>
    (r.id in local ? { ...r, favourite: local[r.id] } : r)), [reports, local]);

  const toggleFav = (r: Report) => {
    const next = !r.favourite;
    if (!props.onToggleFavourite) setLocal(m => ({ ...m, [r.id]: next }));
    props.onToggleFavourite?.(r.id, next);
  };


  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);


  const numbers = useMemo(() => {
    const m = new Map<string, number>();
    let n = 0;
    for (const a of AREA_ORDER) {
      for (const r of withFav) {
        if (r.area === a && r.allowed !== false) m.set(r.id, ++n);
      }
    }
    return m;
  }, [withFav]);

  const shown = useMemo(
    () => groupByArea(filterReports(withFav, filters)).flatMap(g => g.reports), [withFav, filters]);

  const viewHits = useMemo(() => filters.query.trim()
    ? savedViews.filter(v => {
        const parent = withFav.find(r => r.id === v.reportId && r.allowed !== false);
        return parent && (filters.area === 'all' || parent.area === filters.area)
          && (!filters.favouritesOnly || v.favourite)
          && matchesView(v, filters.query, withFav);
      }) : [], [savedViews, filters, withFav]);
  const entries = [...viewHits, ...shown];
  const activeIndex = Math.min(active, Math.max(0, entries.length - 1));

  const move = (delta: number) => {
    if (entries.length === 0) return;
    setActive(() => {
      const next = Math.max(0, Math.min(entries.length - 1, activeIndex + delta));
      window.setTimeout(() => {
        listRef.current
          ?.querySelector(`[data-i="${next}"]`)
          ?.scrollIntoView({ block: 'nearest' });
      }, 0);
      return next;
    });
  };

  const openActive = () => {
    const r = entries[activeIndex];
    if (r) window.location.assign(r.href);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      const typing = el instanceof HTMLInputElement
        || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
        || (el instanceof HTMLElement && el.isContentEditable);
      if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const counts = useMemo(
    () => areaCounts(withFav, filters), [withFav, filters]);
  const groups = useMemo(() => groupByArea(shown), [shown]);
  const favs = useMemo(() => favourites(withFav), [withFav]);
  const filtering = filters.query !== '' || filters.area !== 'all'
    || filters.favouritesOnly;

  const theme = props.theme;

  if (status === 'forbidden') {
    return (
      <div className="thinkway-reports" data-theme={theme}>
        <Header reports={[]} />
        <div className="rp-body">
          <div className="rp-blank">
            <span className="rp-blank__i" aria-hidden="true"><Lock size={20} /></span>
            <h2>You do not have access to performance reports</h2>
            <p>Reporting is granted per module. Ask an administrator if you
              need it.</p>
          </div>
        </div>
      </div>);
  }

  return (
    <div className="thinkway-reports" data-theme={theme}>
      <Header reports={withFav} settingsHref={props.settingsHref}
        known={status === 'ok'} navigation={props.navigation} />

      <div className="rp-body">
        {status === 'loading' ? <Skeleton /> : status === 'error' ? (
          <div className="rp-blank" role="alert">
            <span className="rp-blank__i rp-blank__i--bad" aria-hidden="true">
              <Warn size={20} /></span>
            <h2>The report catalogue could not be loaded</h2>
            <p>This is not the same as having no reports — the list is
              unknown. Nothing has changed.</p>
            {props.onRetry && (
              <button type="button" className="rp-btn rp-btn--pri"
                onClick={props.onRetry}>Try again</button>)}
          </div>
        ) : (<>
          {props.savedViewsError ? <section className="rp-saved rp-saved--none" role="alert">
            <h2>Saved views could not be loaded</h2><p>{props.savedViewsError}</p>
            <button type="button" className="rp-btn" onClick={props.onRetry}>Try again</button>
          </section> : <SavedViews views={filters.favouritesOnly ? savedViews.filter(v => v.favourite) : savedViews} reports={withFav}
            allSavedHref={props.allSavedHref} />}
          <section className="rp-dir" aria-labelledby="rp-dir-h">
            <div className="rp-dir__h">
              <h2 id="rp-dir-h">All reports</h2>

              <label className="rp-search">
                <Search />
                <input ref={searchRef} type="search" value={filters.query}
                  placeholder={`Search or browse ${withFav.length} report${
                    withFav.length === 1 ? '' : 's'}`}
                  aria-label="Search or browse reports by name, description or area"
                  aria-describedby="rp-hint rp-live"
                  autoComplete="off"
                  onChange={e => {
                    setFilters(f => ({ ...f, query: e.target.value }));
                    setActive(0);
                  }}
                  onKeyDown={e => {
                    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
                    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
                    else if (e.key === 'Enter') { e.preventDefault(); openActive(); }
                    else if (e.key === 'Escape' && filters.query) {
                      e.preventDefault();
                      setFilters(f => ({ ...f, query: '' }));
                    }
                  }} />
                {filters.query ? (
                  <button type="button" className="rp-icon"
                    aria-label="Clear search"
                    onClick={() => {
                      setFilters(f => ({ ...f, query: '' }));
                      searchRef.current?.focus();
                    }}>
                    <Close /></button>
                ) : (
                  <kbd className="rp-kbd" aria-hidden="true">/</kbd>)}
              </label>
              <span className="rp-hint" id="rp-hint" aria-hidden="true">
                <kbd>↑</kbd><kbd>↓</kbd> move · <kbd>↵</kbd> open
              </span>
              <span className="rp-sr" id="rp-live" role="status" aria-live="polite">
                {entries.length} result{entries.length === 1 ? '' : 's'} match
                {entries.length === 1 ? 'es' : ''}
                {entries.length > 0 ? `. ${entries[activeIndex]?.title ?? ''} highlighted.` : '.'}
              </span>

              <span className="rp-sp" />

              <button type="button"
                className={'rp-chip' + (filters.favouritesOnly ? ' is-on' : '')}
                aria-pressed={filters.favouritesOnly}
                onClick={() => setFilters(f =>
                  ({ ...f, favouritesOnly: !f.favouritesOnly }))}>
                <Star on={filters.favouritesOnly} /> Favourites
                <i>{favs.length}</i>
              </button>
            </div>

            <div className="rp-areas" role="group" aria-label="Filter by area">
              <button type="button"
                className={'rp-area' + (filters.area === 'all' ? ' is-on' : '')}
                aria-pressed={filters.area === 'all'}
                onClick={() => setFilters(f => ({ ...f, area: 'all' }))}>
                All <i>{counts.all}</i>
              </button>
              {AREA_ORDER.filter(a => counts[a] > 0 || filters.area === a)
                .map(a => (
                  <button type="button" key={a}
                    className={'rp-area' + (filters.area === a ? ' is-on' : '')}
                    aria-pressed={filters.area === a}
                    onClick={() => setFilters(f => ({ ...f, area: a }))}>
                    <span className={`rp-dot rp-dot--${a}`} aria-hidden="true" />
                    {AREA_LABEL[a]} <i>{counts[a]}</i>
                  </button>))}
            </div>

            <div ref={listRef}>
            {viewHits.length > 0 && (
              <section className="rp-group rp-group--views"
                aria-labelledby="rp-g-views">
                <h3 id="rp-g-views" className="rp-group__h">
                  Saved views<i>{viewHits.length}</i></h3>
                <ul className="rp-list">
                  {viewHits.map((v, i) => {
                    const parent = withFav.find(r => r.id === v.reportId);
                    return (
                      <li className={"rp-row rp-row--view" + (i === activeIndex ? " is-active" : "")} key={v.id} data-i={i} onMouseEnter={() => setActive(i)}>
                        <span className="rp-no" aria-hidden="true">★</span>
                        <span className="rp-row__t">
                          <Link className="rp-row__link" href={v.href}>
                            <Mark text={v.title} query={filters.query} />
                          </Link>
                          <span className="rp-row__s">
                            {parent ? `${parent.title} · ` : ''}
                            {v.columns} columns · {v.currency}
                          </span>
                        </span>
                        <span className="rp-lead" aria-hidden="true" />
                        <span className={'rp-vis rp-vis--' + v.visibility}>
                          {v.visibility === 'shared' ? <Users /> : <Lock />}
                          {v.visibility === 'shared' ? 'Shared' : 'Private'}
                        </span>
                      </li>);
                  })}
                </ul>
              </section>)}

            {shown.length === 0 && viewHits.length === 0 ? (
              <div className="rp-empty">
                <p><b>No report matches
                  {filters.query ? ` “${filters.query}”` : ' these filters'}.</b></p>
                <p>Search covers the name, the description and the area.</p>
                <button type="button" className="rp-btn"
                  onClick={() => setFilters(EMPTY_FILTERS)}>
                  Clear filters</button>
              </div>
            ) : shown.length === 0 ? null : (
              <div className="rp-groups">
                {groups.map(g => (
                  <section key={g.area} className="rp-group"
                    aria-labelledby={`rp-g-${g.area}`}>
                    <h3 id={`rp-g-${g.area}`} className="rp-group__h">
                      <span className={`rp-dot rp-dot--${g.area}`} aria-hidden="true" />
                      {AREA_LABEL[g.area]}
                      <i>{g.reports.length}</i>
                    </h3>
                    <ul className="rp-list">
                      {g.reports.map(r => {
                        const i = viewHits.length + shown.indexOf(r);
                        return (
                          <ReportRow key={r.id} report={r} index={i}
                            number={numbers.get(r.id) ?? 0}
                            active={i === activeIndex}
                            query={filters.query}
                            reason={matchReason(r, filters.query)}
                            onHover={() => setActive(i)}
                            onFav={() => toggleFav(r)} />);
                      })}
                    </ul>
                  </section>))}
              </div>)}

            </div>
            {filtering && shown.length > 0 && (
              <p className="rp-dir__f">
                Showing <b>{shown.length}</b> of {withFav.filter(r => r.allowed !== false).length}
                {' '}reports.
                <button type="button" className="rp-link"
                  onClick={() => setFilters(EMPTY_FILTERS)}>Clear filters</button>
              </p>)}
          </section>
        </>)}
      </div>
    </div>
  );
}

function Header({ reports, settingsHref, known = true, navigation }: {
  navigation?: React.ReactNode;
  reports: Report[];
  settingsHref?: string;
  known?: boolean;
}) {
  return (
    <header className="rp-head">
      <Link className="rp-mark" href="/media" aria-label="Thinkway home">
        <span className="rp-mark__g" aria-hidden="true">T</span>
        <span className="rp-mark__w">Thinkway</span>
      </Link>
      <div className="rp-head__t">
        <p className="rp-crumb">
          <span>Media</span><i aria-hidden="true">/</i><span>Reports</span>
        </p>
        <h1>Performance reports</h1>
        <p className="rp-sub">{known
          ? catalogueSummary(reports)
          : 'Finance, commercial, cash, talent and planning'}</p>
      </div>
      <span className="rp-sp" />
      <nav className="rp-head__n" aria-label="Related pages">
        <Link className="rp-onblue" href={settingsHref ?? '/reports/settings'}>
          <Gear /> Report settings</Link>
        {reports.some(r => r.id === 'executive-dashboard' && r.allowed !== false) &&
          <Link className="rp-onblue" href="/dashboard">Executive finance</Link>}
        {navigation}
      </nav>
    </header>);
}

function SavedViews({ views, reports, allSavedHref }: {
  views: ReportsIndexProps['savedViews'];
  reports: Report[];
  allSavedHref?: string;
}) {
  if (views.length === 0) {
    return (
      <section className="rp-saved rp-saved--none" aria-labelledby="rp-sv-h">
        <h2 id="rp-sv-h">Saved views</h2>
        <p>
          A saved view keeps a report&apos;s columns, currency and filters so you
          can reopen it exactly as you left it. Build a custom report and save a view
          to see it here.
        </p>
      </section>);
  }

  return (
    <section className="rp-saved" aria-labelledby="rp-sv-h">
      <div className="rp-saved__h">
        <h2 id="rp-sv-h">Saved views</h2>
        <span className="rp-count">{views.length}</span>
        <span className="rp-sp" />
        <Link className="rp-link" href={allSavedHref ?? '/reports/settings'}>
          All saved views <ArrowRight /></Link>
      </div>
      <ul className="rp-saved__l">
        {views.map(v => {
          const parent = reports.find(r => r.id === v.reportId);
          return (
            <li key={v.id}>
              <Link className="rp-sv" href={v.href}>
                <span className="rp-sv__t">
                  <b>{v.title}</b>
                  <span>
                    {parent ? `${parent.title} · ` : ''}
                    {v.columns} columns · {v.currency}
                  </span>
                </span>
                <span className={'rp-vis rp-vis--' + v.visibility}>
                  {v.visibility === 'shared' ? <Users /> : <Lock />}
                  {v.visibility === 'shared' ? 'Shared' : 'Private'}
                </span>
                <ArrowRight />
              </Link>
              <Link className="rp-icon rp-sv__set" href={v.settingsHref}
                aria-label={`Settings for ${v.title}`}><Gear /></Link>
            </li>);
        })}
      </ul>
    </section>);
}

function ReportRow({
  report: r, index, number, active, query, reason, onFav, onHover,
}: {
  report: Report;
  index: number;
  number: number;
  active: boolean;
  query: string;
  reason?: MatchReason;
  onFav: () => void;
  onHover: () => void;
}) {
  return (
    <li className={'rp-row' + (active ? ' is-active' : '')}
      data-i={index} onMouseEnter={onHover}>
      <button type="button"
        className={'rp-fav' + (r.favourite ? ' is-on' : '')}
        aria-pressed={!!r.favourite}
        aria-label={r.favourite
          ? `Remove ${r.title} from favourites`
          : `Add ${r.title} to favourites`}
        onClick={onFav}>
        <Star on={!!r.favourite} />
      </button>

      <span className="rp-no" aria-hidden="true">
        {String(number).padStart(2, '0')}</span>

      <span className="rp-row__t">
        <Link className="rp-row__link" href={r.href}
          >
          <Mark text={r.title} query={query} />
        </Link>
        <span className="rp-row__s">
          <Mark text={r.summary} query={query} />
          {(reason === 'area' || reason === 'format') && (
            <em className="rp-why">
              matches {reason === 'area'
                ? AREA_LABEL[r.area]
                : r.formats.map(f => FORMAT_LABEL[f])
                  .find(l => l.toLowerCase().includes(query.trim().toLowerCase()))
                  ?? 'export'}
            </em>)}
        </span>
      </span>
      <span className="rp-lead" aria-hidden="true" />
      <span className="rp-acts">
        {r.formats.length > 0 ? (
          <ExportMenu report={r} />
        ) : (
          <span className="rp-act rp-act--mute" title="Open report to view available actions"
            aria-label="Open report to view available actions"><Screen /></span>)}
        <CopyLink href={r.href} title={r.title} />
        <Link className="rp-act rp-act--go" href={r.href} aria-label={`Open ${r.title}`}><ArrowRight /></Link>
      </span>
    </li>);
}

function ExportMenu({ report: r }: {
  report: Report;
}) {
  const [open, setOpen] = useState(false);

  const box = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      box.current?.querySelector<HTMLElement>('button')?.focus();
    };
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  return (
    <span className="rp-menu" ref={box}>
      <button type="button" className={'rp-act' + (open ? ' is-open' : '')}
        aria-expanded={open}

        title={`Export options for ${r.title}: ${r.formats.map(f => FORMAT_LABEL[f]).join(', ')}`}
        aria-label={`Export options for ${r.title}: ${r.formats.map(f => FORMAT_LABEL[f]).join(', ')}`}
        onClick={() => setOpen(v => !v)}>
        <Download />
      </button>
      {open && (
        <span className="rp-menu__p"
          aria-label={`Export ${r.title} as`}>
          <span className="rp-menu__h">Available in this report</span>
          <span className="rp-menu__g">{r.formats.map(f => (
            <span className="rp-menu__f" key={f}>{FORMAT_LABEL[f]}</span>))}</span>
          <Link className="rp-link rp-export-link" href={r.href}>Open report to export <ArrowRight /></Link>
        </span>)}
    </span>);
}

function CopyLink({ href, title }: { href: string; title: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const label = state === 'done' ? 'Link copied' : state === 'error'
    ? 'Could not copy link. Try again.' : 'Copy link to ' + title;
  return <>
    <button type="button" className={'rp-act' + (state === 'done' ? ' is-done' : '')}
      title={label} aria-label={label} onClick={async () => {
        try {
          await navigator.clipboard.writeText(new URL(href, window.location.origin).toString());
          setState('done');
        } catch { setState('error'); }
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setState('idle'), 2000);
      }}>
      {state === 'done' ? <Check /> : <Copy />}
    </button>
    <span className="rp-sr" role="status">{state !== 'idle' ? label : ''}</span>
  </>;
}

function Mark({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{text}</>;
  return (<>
    {text.slice(0, i)}
    <mark>{text.slice(i, i + q.length)}</mark>
    {text.slice(i + q.length)}
  </>);
}

function Skeleton() {
  return (
    <div className="rp-skel" aria-busy="true">
      <span className="rp-sr">Loading reports…</span>
      <div className="rp-skel__saved" />
      <div className="rp-skel__bar" />
      <div className="rp-skel__list">
        {[0, 1, 2, 3, 4, 5, 6].map(i => <span key={i} />)}
      </div>
    </div>);
}
