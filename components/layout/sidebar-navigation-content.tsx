"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AppNavLink } from "@/components/navigation/app-nav-link";
import { CONTROL_CENTER, findNavigation, recordSearchTerm, type SearchItem } from "@/lib/search/navigation";
import { NAV_SECTIONS, DAILY_NAV_ITEMS, activeNavigationHref } from "./app-navigation";
import { SidebarSuiteIcon } from "./sidebar-suite-icons";
import { DailyWorkNavigation } from "./daily-work-navigation";
import { useModuleAccess, useNavigationSearch } from "./module-access-provider";

const STORAGE = "thinkway-sidebar-collapsed-groups-v2";
const accents: Record<string, string> = { Home: "home", "Campaign workspace": "campaign", Discovery: "discovery", "Clients & brands": "clients", Vendors: "vendors", Finance: "finance", Operations: "operations", Insights: "insights", Administration: "admin" };
const allGroups = NAV_SECTIONS.reduce<{ name: string; sections: typeof NAV_SECTIONS }[]>((result, section) => {
  if (section.group) result.push({ name: section.group, sections: [] });
  result[result.length - 1].sections.push(section);
  return result;
}, []);

type NavItem = (typeof NAV_SECTIONS)[number]["items"][number];
type History = { queries: string[]; pages: string[] };
type RecordResults = { key: string; items: SearchItem[]; partial: boolean };
const EMPTY_HISTORY: History = { queries: [], pages: [] };

function recent(value: string, values: string[]) {
  return [value, ...values.filter(item => item !== value)].slice(0, 5);
}

function readHistory(key: string): History {
  try {
    const history = JSON.parse(sessionStorage.getItem(key) ?? "{}");
    const strings = (values: unknown) => Array.isArray(values)
      ? values.filter((entry): entry is string => typeof entry === "string").slice(0, 5) : [];
    return { pages: strings(history.pages), queries: strings(history.queries) };
  } catch { return EMPTY_HISTORY; }
}

function writeHistory(key: string, history: History) {
  try { sessionStorage.setItem(key, JSON.stringify(history)); } catch { /* Optional session history. */ }
}

export function SidebarNavigationContent({ onNavigate, onClose, focusRequest = 0, searchOnly = false, handleResult }: {
  onNavigate?: () => void;
  onClose?: () => void;
  focusRequest?: number;
  searchOnly?: boolean;
  handleResult?: (href: string) => boolean;
}) {
  const modules = useModuleAccess();
  const catalog = useNavigationSearch();
  const controlCenterVisible = catalog?.items.some(item => item.href === CONTROL_CENTER);
  const groups = allGroups.map(group => ({ ...group, sections: group.sections.map(section => ({
    ...section, items: section.items.filter(item =>
      (item.href !== "/accounting" || modules.accounting) &&
      (item.href !== CONTROL_CENTER || controlCenterVisible)),
  })) }));
  const pathname = usePathname();
  const active = activeNavigationHref(pathname);
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [shortcut, setShortcut] = useState("Ctrl K");
  const [closed, setClosed] = useState(new Set(["Administration"]));
  const [records, setRecords] = useState<RecordResults | null>(null);
  const [history, setHistory] = useState<History>(EMPTY_HISTORY);
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const q = query.trim();
  const term = recordSearchTerm(q);
  const historyKey = catalog ? "thinkway-search-v1:" + catalog.actorId : "";
  const allowedPage = Boolean(catalog?.items.some(item => item.href === pathname));
  const recordKey = historyKey + ":" + term;
  const recordMatch = records?.key === recordKey ? records : null;
  const canSearchRecords = Boolean(historyKey) && term.length >= 3;
  const loading = canSearchRecords && !recordMatch;
  const matches = findNavigation(catalog?.items ?? [], q);
  const grouped = new Map<string, SearchItem[]>();
  for (const item of [...matches, ...(canSearchRecords ? recordMatch?.items ?? [] : [])]) {
    grouped.set(item.category, [...(grouped.get(item.category) ?? []), item]);
  }

  useEffect(() => {
    // Browser-only preferences are read after hydration to preserve server markup.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShortcut(/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K");
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE) ?? "null");
      if (Array.isArray(saved)) setClosed(new Set(saved.filter(value => typeof value === "string")));
    } catch { /* Storage is optional. */ }
  }, []);

  useEffect(() => {
    if (!historyKey || !allowedPage) return;
    const saved = readHistory(historyKey);
    writeHistory(historyKey, { ...saved, pages: recent(pathname, saved.pages) });
  }, [historyKey, allowedPage, pathname]);

  useEffect(() => { if (focusRequest) search.current?.focus(); }, [focusRequest]);

  useEffect(() => {
    if (!canSearchRecords) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/global-search", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: term }), signal: controller.signal, cache: "no-store",
        });
        if (!response.ok) throw new Error("Search unavailable");
        const result = await response.json() as Omit<RecordResults, "key">;
        if (!controller.signal.aborted) setRecords({ ...result, key: recordKey });
      } catch {
        if (!controller.signal.aborted) setRecords({ key: recordKey, items: [], partial: true });
      }
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [canSearchRecords, term, recordKey]);

  function toggle(key: string) {
    const next = new Set(closed);
    if (next.has(key)) next.delete(key); else next.add(key);
    setClosed(next);
    try { localStorage.setItem(STORAGE, JSON.stringify([...next])); } catch { /* Storage is optional. */ }
  }

  function highlight(label: string) {
    const index = label.toLowerCase().indexOf(q.toLowerCase());
    return index < 0 || !q ? label : <>{label.slice(0, index)}<mark>{label.slice(index, index + q.length)}</mark>{label.slice(index + q.length)}</>;
  }

  function openResult() {
    if (historyKey && q) {
      const saved = readHistory(historyKey);
      writeHistory(historyKey, { ...saved, queries: recent(q, saved.queries) });
    }
    setQuery("");
    setFocused(false);
    onNavigate?.();
  }

  function clear() {
    setRecords(null);
    setQuery("");
    search.current?.focus();
  }

  function row(item: NavItem, description?: string, key = item.href, isResult = false) {
    return <AppNavLink key={key} href={item.href} onClick={isResult ? event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (handleResult?.(item.href) === false) { event.preventDefault(); return; }
      openResult();
    } : onNavigate} className={description ? "sb__row sb__hit" : "sb__row"} aria-current={active === item.href ? "page" : undefined} data-echo={!q && DAILY_NAV_ITEMS.some(pin => pin.href === item.href) ? "" : undefined} title={item.label}>
      <SidebarSuiteIcon name={item.icon} className="ic" />
      <span className="sb__label"><span>{highlight(item.label)}</span>{description && <span className="sb__crumb">{description}</span>}</span>
      {typeof item.count === "number" && item.count > 0 && <span className="sb__badge">{item.count}</span>}
    </AppNavLink>;
  }

  function heading(name: string, key: string, containsActive: boolean, sub = false) {
    return <button type="button" className={sub ? "sb__sgh" : "sb__gh"} aria-expanded={!closed.has(key)} onClick={() => toggle(key)}>
      <span>{name}</span>{closed.has(key) && containsActive && <span className="dot" aria-label="Contains current page" />}<em aria-hidden>▾</em>
    </button>;
  }
  const recentPages = history.pages.flatMap(href => catalog?.items.find(item => item.href === href) ?? []);
  const showHistory = focused && !q && (recentPages.length > 0 || history.queries.length > 0);
  const showResults = Boolean(q) || showHistory;

  return <div className="sb__navigation" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
  }} onKeyDown={event => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (query) clear();
      else {
        setFocused(false);
        if (onClose) onClose(); else search.current?.blur();
      }
    }
    if (showResults && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      const options = Array.from(results.current?.querySelectorAll<HTMLElement>("[data-search-options] a, [data-search-option]") ?? []);
      if (!options.length) return;
      event.preventDefault();
      const index = options.indexOf(document.activeElement as HTMLElement);
      const next = event.key === "ArrowDown" ? (index + 1) % options.length :
        index < 0 ? options.length - 1 : (index - 1 + options.length) % options.length;
      options[next]?.focus();
    }
  }}>
    <div className="sb__search">
      <span className="ic"><SidebarSuiteIcon name="search" /></span>
      <input ref={search} value={query} maxLength={80} onFocus={() => {
        if (historyKey) setHistory(readHistory(historyKey));
        setFocused(true);
      }} onChange={event => setQuery(event.target.value)} placeholder="Search navigation…" aria-label="Search navigation" dir="auto" onKeyDown={event => {
        if (event.key === "Enter" && showResults && !event.nativeEvent.isComposing) {
          event.preventDefault();
          results.current?.querySelector<HTMLElement>("[data-search-options] a, [data-search-option]")?.click();
        }
      }} />
      {query ? <button type="button" className="sb__clear" aria-label="Clear navigation search" onClick={clear}>×</button> : <span className="sb__kbd">{shortcut}</span>}
    </div>
    <div className="sb__scroll" ref={results}>
      {q ? <div aria-label="Global search results" data-search-options>
        {[...grouped].map(([category, items]) => <section key={category} aria-label={category}>
          <div className="sb__sgh">{category}</div>
          {items.map(item => row(item, item.description, item.href + ":" + item.label, true))}
        </section>)}
        <div role="status" aria-live="polite">
          {loading && <div className="sb__none">Searching records…</div>}
          {recordMatch?.partial && <div className="sb__none">Some records could not be searched. Try again shortly.</div>}
          {!loading && !grouped.size && <div className="sb__none">
            <b>No matching results</b><span>Try a different name, handle, or reference number.</span>
          </div>}
        </div>
      </div> : showHistory ? <div aria-label="Recent search activity" data-search-options>
        {history.queries.length > 0 && <section aria-label="Recent searches">
          <div className="sb__sgh">Recent searches</div>
          {history.queries.map(value => <button key={value} type="button" className="sb__row sb__hit w-full text-start" data-search-option onClick={() => {
            setRecords(null); setQuery(value); search.current?.focus();
          }}><SidebarSuiteIcon name="search" className="ic" /><span className="sb__label" dir="auto">{value}</span></button>)}
        </section>}
        {recentPages.length > 0 && <section aria-label="Recently visited">
          <div className="sb__sgh">Recently visited</div>
          {recentPages.map(item => row(item, item.description, item.href, true))}
        </section>}
      </div> : searchOnly ? null : <>
        <DailyWorkNavigation pathname={pathname} onNavigate={onNavigate} />
        {groups.map(group => <section key={group.name} data-group-body={accents[group.name]}>
          {heading(group.name, group.name, group.sections.some(section => section.items.some(item => item.href === active)))}
          {!closed.has(group.name) && group.sections.map((section, index) => section.subgroup ? <div className="sb__sub" key={section.subgroup}>
            {heading(section.subgroup, section.subgroup, section.items.some(item => item.href === active), true)}
            {!closed.has(section.subgroup) && <div className="sb__items">{section.items.map(item => row(item))}</div>}
          </div> : <div key={index} className="sb__items">{section.items.map(item => row(item))}</div>)}
        </section>)}
      </>}
    </div>
    {showResults && <div className="sb__search-help" aria-hidden>↑ ↓ Navigate · Enter to open</div>}
  </div>;
}
