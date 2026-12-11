"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Download, Link2, ThumbsDown, ThumbsUp } from "lucide-react";
import styles from "./report.module.css";

export function ReportNavigation({ sections, name, avatar }: {
  sections: ReadonlyArray<readonly [string, string]>;
  name: string;
  avatar: ReactNode;
}) {
  const [active, setActive] = useState(sections[0]?.[0]);
  const [compact, setCompact] = useState(false);
  const navigation = useRef<HTMLDivElement>(null);
  const links = useRef<HTMLElement>(null);
  const indicator = useRef<HTMLElement>(null);

  useEffect(() => {
    const nodes = sections.map(([id]) => document.getElementById(id));
    const sticky = navigation.current;
    const hero = sticky?.previousElementSibling;
    const scroller = sticky?.closest("main");
    function update() {
      if (!sticky || !sticky.offsetHeight) return;
      const edge = (scroller?.getBoundingClientRect().top ?? 0) + 1;
      const section = [...nodes].reverse().find(node => node && node.getBoundingClientRect().top <= edge + sticky.offsetHeight + 20);
      setActive(section?.id ?? sections[0]?.[0]);
      setCompact(Boolean(hero && hero.getBoundingClientRect().bottom <= edge));
    }
    update();
    const observer = new ResizeObserver(update);
    if (sticky) observer.observe(sticky);
    window.addEventListener("scroll", update, { capture: true, passive: true });
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [sections]);

  useLayoutEffect(() => {
    const nav = links.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current="location"]');
    const mark = indicator.current;
    if (!nav || !current || !mark) return;
    function layout() {
      if (!current || !mark) return;
      mark.style.width = current.offsetWidth + "px";
      mark.style.transform = "translateX(" + current.offsetLeft + "px)";
    }
    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(nav);
    observer.observe(current);
    if (nav.scrollWidth > nav.clientWidth && current.offsetLeft + current.offsetWidth > nav.scrollLeft + nav.clientWidth) {
      nav.scrollTo({ left: current.offsetLeft + current.offsetWidth - nav.clientWidth, behavior: "instant" });
    } else if (current.offsetLeft < nav.scrollLeft) {
      nav.scrollTo({ left: current.offsetLeft, behavior: "instant" });
    }
    return () => observer.disconnect();
  }, [active]);

  return <div ref={navigation} className={styles.sticky}>
    {compact && <div className={styles.compactIdentity} aria-hidden="true">{avatar}<strong>{name}</strong></div>}
    <nav ref={links} className={styles.navigation} aria-label="Report sections">
      {sections.map(([id, title]) => <a key={id} href={"#" + id} onClick={() => setActive(id)}
        aria-current={active === id ? "location" : undefined}>{title}</a>)}
      <i ref={indicator} className={styles.navIndicator} aria-hidden="true" />
    </nav>
    {compact && <div className={styles.compactActions}><button type="button" className={styles.primaryButton} onClick={() => {
      const report = navigation.current?.closest("[data-analytics-print]");
      const trigger = report?.querySelector<HTMLElement>("[data-primary-report-menu]");
      if (!trigger) return;
      const scroller = navigation.current?.closest("main");
      (scroller ?? window).scrollTo({ top: 0 });
      trigger.focus({ preventScroll: true });
      trigger.click();
    }}>Report options</button></div>}
  </div>;
}

export function ContentRail({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  const id = useId();
  const rail = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ start: true, end: true, first: 1, last: count, offset: 0, width: 100 });
  useEffect(() => {
    const element = rail.current;
    if (!element) return;
    function update() {
      if (!element) return;
      const offset = Math.abs(element.scrollLeft);
      const width = element.clientWidth / element.scrollWidth * 100;
      const box = element.getBoundingClientRect();
      const visible = Array.from(element.children).flatMap((child, index) => {
        const bounds = child.getBoundingClientRect();
        return Math.min(box.right, bounds.right) - Math.max(box.left, bounds.left) >= bounds.width / 2 ? [index + 1] : [];
      });
      setPosition({
        start: offset <= 1, end: offset + element.clientWidth >= element.scrollWidth - 2,
        first: visible[0] ?? 1, last: visible.at(-1) ?? count,
        offset: offset / element.scrollWidth * 100, width,
      });
    }
    const observer = new ResizeObserver(update);
    observer.observe(element);
    element.addEventListener("scroll", update, { passive: true });
    update();
    return () => { observer.disconnect(); element.removeEventListener("scroll", update); };
  }, [count]);

  function advance(direction: number) {
    const element = rail.current;
    const card = element?.firstElementChild;
    if (!element || !card) return;
    const rtl = getComputedStyle(element).direction === "rtl" ? -1 : 1;
    element.scrollBy({ left: direction * rtl * (card.getBoundingClientRect().width + 14) * Math.max(1, Math.floor(element.clientWidth / 250)),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  return <div className={styles.contentGroup}>
    <div className={styles.groupHeading}><div><h3>{title}</h3>
      <p className={styles.caption} aria-live="polite">{(title === "Top content" ? "Ranked by engagement. " : "") + "Showing " + position.first + " to " + position.last + " of " + count}</p></div>
      <div className={styles.railButtons}>
        <button type="button" aria-controls={id} aria-label="Previous posts" disabled={position.start} onClick={() => advance(-1)}><ChevronLeft size={16} /></button>
        <button type="button" aria-controls={id} aria-label="Next posts" disabled={position.end} onClick={() => advance(1)}><ChevronRight size={16} /></button>
      </div>
    </div>
    <div id={id} ref={rail} className={styles.contentRail} aria-label={title + ", scroll sideways"} tabIndex={0} onKeyDown={event => {
      if (event.target !== event.currentTarget || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      advance(event.key === "ArrowRight" ? 1 : -1);
    }}>{children}</div>
    <div className={styles.railProgress} aria-hidden="true"><i style={{ insetInlineStart: position.offset + "%", width: position.width + "%" }} /></div>
  </div>;
}

export function ReportTooltip({ title, children, label, text }: { title: string; children: ReactNode; label: string; text?: string }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const touch = useRef(false);
  useLayoutEffect(() => {
    if (!open || !trigger.current || !content.current) return;
    const rect = trigger.current.getBoundingClientRect();
    const { offsetWidth, offsetHeight, style } = content.current;
    style.left = Math.max(12, Math.min(window.innerWidth - offsetWidth - 12, rect.left + (rect.width - offsetWidth) / 2)) + "px";
    style.top = (rect.top > offsetHeight + 20 ? rect.top - offsetHeight - 8 : rect.bottom + 8) + "px";
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const outside = (event: PointerEvent) => { if (event.target !== trigger.current) close(); };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);
  return <>
    <button type="button" ref={trigger} aria-label={label} aria-describedby={open ? id : undefined}
      className={styles.tipButton} data-wide={Boolean(text)}
      onPointerEnter={event => { if (event.pointerType === "mouse") setOpen(true); }}
      onPointerLeave={event => { if (event.pointerType === "mouse") setOpen(false); }}
      onPointerDown={event => { touch.current = event.pointerType !== "mouse"; }}
      onFocus={() => { if (!touch.current) setOpen(true); }}
      onBlur={() => { touch.current = false; setOpen(false); }}
      onClick={() => { if (touch.current) setOpen(value => !value); else setOpen(true); }}
      onKeyDown={event => { if (event.key === "Escape") setOpen(false); }}>{text ?? "?"}</button>
    {open && createPortal(<div ref={content} id={id} role="tooltip" className={styles.tooltip}><strong>{title}</strong>{children}</div>, document.body)}
  </>;
}

export function PriceFeedback() {
  const [answered, setAnswered] = useState(false);
  return <div className={styles.feedback}>
    {answered ? <span role="status">Thanks, your feedback helps tune the estimate.</span> : <>Is this estimate useful?
      <button type="button" aria-label="Yes, useful" onClick={() => setAnswered(true)}><ThumbsUp size={15} /></button>
      <button type="button" aria-label="No, not useful" onClick={() => setAnswered(true)}><ThumbsDown size={15} /></button></>}
  </div>;
}

export function CreatorPlatformTabs({ panels, initialAccountId, heading, printIndex }: {
  panels: Array<{ id: string; label: ReactNode; option: string; status: string; href: string; content: ReactNode }>;
  initialAccountId: string;
  heading: ReactNode;
  printIndex: ReactNode;
}) {
  const id = useId();
  const [selected, setSelected] = useState(initialAccountId);
  const [printScope, setPrintScope] = useState<string>();
  const active = panels.find(panel => panel.id === selected);
  const anchor = panels.find(panel => panel.id === initialAccountId);
  const all = { id: "", label: "All platforms", option: "All platforms" };
  const tabs = [all, ...panels];
  const tabId = (account: string) => id + "-tab-" + account;
  const panelId = (account: string) => id + "-panel-" + account;

  useEffect(() => {
    const reset = () => setPrintScope(undefined);
    window.addEventListener("afterprint", reset);
    return () => window.removeEventListener("afterprint", reset);
  }, []);

  if (!anchor) return null;
  function print(scope?: string) {
    flushSync(() => setPrintScope(scope));
    window.print();
  }

  return <div data-analytics-print data-single-platform={printScope || undefined}>
    <header className={styles.report}>
      <div className={styles.heroBar}>
        <div><a href="/discovery">Discovery</a><span aria-hidden="true"> / </span><strong>Profile Analytics</strong></div>
        <div className={styles.headerActions}>
          <label className={styles.caption}>Platform{" "}
            <select className={styles.outlineButton} value={selected} onChange={event => setSelected(event.target.value)}>
              {tabs.map(tab => <option key={tab.id} value={tab.id}>{tab.option}</option>)}
            </select>
          </label>
          <ExportReport reportHref={active?.href ?? anchor.href} printAll={() => print()}
            printPlatform={active?.status === "saved" ? () => print(active.id) : undefined} />
        </div>
      </div>
      {heading}
      <div role="tablist" aria-label="Creator platforms" data-creator-tabs>
        {tabs.map((tab, index) => <button key={tab.id} type="button" role="tab" id={tabId(tab.id)}
          className={styles.outlineButton} aria-controls={panelId(tab.id)} aria-selected={tab.id === selected}
          tabIndex={tab.id === selected ? 0 : -1} onClick={() => setSelected(tab.id)}
          onKeyDown={event => {
            const rtl = getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
            const delta = event.key === "ArrowRight" ? rtl : event.key === "ArrowLeft" ? -rtl : 0;
            if (!delta && event.key !== "Home" && event.key !== "End") return;
            event.preventDefault();
            const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
              : (index + delta + tabs.length) % tabs.length;
            setSelected(tabs[next].id);
            document.getElementById(tabId(tabs[next].id))?.focus();
          }}>{tab.label}</button>)}
      </div>
      {!printScope && printIndex}
    </header>
    <div id={panelId("")} role={selected ? undefined : "tabpanel"} aria-labelledby={selected ? undefined : tabId("")}>
      {panels.map(panel => <div key={panel.id} role={selected ? "tabpanel" : undefined} id={panelId(panel.id)}
        aria-labelledby={selected ? tabId(panel.id) : undefined} tabIndex={selected ? 0 : undefined}
        data-inactive={Boolean(selected && panel.id !== selected)} data-report-status={panel.status}
        data-skip-print={printScope && panel.id !== printScope ? true : undefined}>
        {panel.content}
      </div>)}
    </div>
  </div>;
}

function ExportReport({ reportHref, printAll, printPlatform }: {
  reportHref: string;
  printAll: () => void;
  printPlatform?: () => void;
}) {
  const [toast, setToast] = useState("");
  const details = useRef<HTMLDetailsElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !details.current?.contains(event.target) && details.current) {
        details.current.open = false;
      }
    }
    document.addEventListener("pointerdown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      clearTimeout(timer.current);
    };
  }, []);
  function close() {
    if (details.current) details.current.open = false;
  }
  async function copy() {
    close();
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(new URL(reportHref, window.location.origin).href);
      setToast("Link copied");
    } catch {
      setToast("Couldn’t copy the link. Try again.");
    }
    timer.current = setTimeout(() => setToast(""), 2200);
  }

  return <>
    <details ref={details} data-report-options onKeyDown={event => {
      if (event.key === "Escape") {
        close();
        details.current?.querySelector("summary")?.focus();
      }
    }}>
      <summary data-primary-report-menu className={styles.primaryButton}>Report options <ChevronDown aria-hidden="true" size={14} /></summary>
      <div className={styles.menu}>
        <button type="button" className={styles.menuItem} onClick={() => void copy()}><Link2 aria-hidden="true" />
          <span><strong>Copy saved report link</strong><small>Opens this creator report on the selected platform</small></span>
        </button>
        {printPlatform && <button type="button" className={styles.menuItem} onClick={() => { close(); printPlatform(); }}><Download aria-hidden="true" />
          <span><strong>Save selected platform as PDF</strong><small>Exports the platform shown in the report</small></span>
        </button>}
        <button type="button" className={styles.menuItem} onClick={() => { close(); printAll(); }}><Download aria-hidden="true" />
          <span><strong>Save all platforms as PDF</strong><small>Includes every saved platform and shows where data is missing</small></span>
        </button>
      </div>
    </details>
    {!!toast && createPortal(<div role="status" className={styles.toast}>{toast === "Link copied" && <Check size={16} />}{toast}</div>, document.body)}
  </>;
}

export function SnapshotAge({ stamp }: { stamp: string }) {
  const [days, setDays] = useState<number | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const day = 86400000;
      setDays(Math.max(0, Math.floor(Date.now() / day) - Math.floor(Date.parse(stamp) / day)));
    });
    return () => cancelAnimationFrame(frame);
  }, [stamp]);
  if (days === null) return null;
  return days === 0 ? ", today" : ", " + days + (days === 1 ? " day old" : " days old");
}

export function PrintDate() {
  const [date, setDate] = useState("");
  useEffect(() => {
    const update = () => setDate(new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" }).format(new Date()));
    update();
    window.addEventListener("beforeprint", update);
    return () => window.removeEventListener("beforeprint", update);
  }, []);
  return <span>{date}</span>;
}

export function RankScroller({ title, children, printLimit, amber }: {
  title: string; children: ReactNode; printLimit: 6 | 10; amber?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [atEnd, setAtEnd] = useState(true);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const update = () => setAtEnd(node.scrollTop + node.clientHeight >= node.scrollHeight - 2);
    const observer = new ResizeObserver(update);
    observer.observe(node);
    update();
    node.addEventListener("scroll", update, { passive: true });
    return () => { observer.disconnect(); node.removeEventListener("scroll", update); };
  }, []);
  return <div ref={ref} tabIndex={0} aria-label={title} role="group" className={styles.rankScroller}
    data-at-end={atEnd} data-print-limit={printLimit} style={amber ? { "--rank-fill": "var(--amber)" } as CSSProperties : undefined}>
    <ol className={styles.ranked}>{children}</ol>
  </div>;
}

export function AvatarImage({ url }: { url: string }) {
  return <img src={url} alt="" referrerPolicy="no-referrer" className={styles.avatarPhoto}
    onError={event => { event.currentTarget.hidden = true; }} />;
}
