"use client";

import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { ChevronLeft, ChevronRight, Image as ImageIcon } from "lucide-react";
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
    window.addEventListener("resize", layout);
    if (current.offsetLeft < nav.scrollLeft || current.offsetLeft + current.offsetWidth > nav.scrollLeft + nav.clientWidth) {
      nav.scrollLeft = current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
    }
    return () => window.removeEventListener("resize", layout);
  }, [active]);

  return <div ref={navigation} className={styles.sticky}>
    {compact && <div className={styles.compactIdentity} aria-hidden="true">{avatar}<strong>{name}</strong></div>}
    <nav ref={links} className={styles.navigation} aria-label="Report sections">
      {sections.map(([id, title]) => <a key={id} href={"#" + id} onClick={() => setActive(id)}
        aria-current={active === id ? "location" : undefined}>{title}</a>)}
      <i ref={indicator} className={styles.navIndicator} aria-hidden="true" />
    </nav>
    {compact && <div className={styles.compactActions}><button type="button" className={styles.primaryButton} onClick={() => {
      const report = navigation.current?.closest("[data-report-status]");
      const trigger = report?.querySelector<HTMLElement>("[data-primary-report-menu]");
      if (!trigger) return;
      trigger.scrollIntoView({ block: "center" });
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
      const card = (element.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0;
      const gap = 14;
      const step = card + gap;
      const first = Math.min(count, Math.ceil((offset - 2) / step) + 1);
      const last = Math.min(count, Math.max(first, Math.floor((offset + element.clientWidth + gap + 2) / step)));
      setPosition({
        start: offset <= 1, end: offset + element.clientWidth >= element.scrollWidth - 2,
        first, last,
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
      <p className={styles.caption} aria-live="polite">{(title === "Top content" ? "Ranked by engagement. " : "") + "Showing " + position.first + " to " + position.last + " of " + count}</p>
      <p className={styles.printOnly}>Showing {Math.min(6, count)} of {count} posts</p></div>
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

export function PriceFeedback({ prompt, confirmation }: { prompt: ReactNode; confirmation: ReactNode }) {
  const [answered, setAnswered] = useState(false);
  return <div className={styles.feedback} onClick={event => {
    if ((event.target as Element).closest("button")) setAnswered(true);
  }}>
    {answered ? confirmation : prompt}
  </div>;
}

const ReportPrint = createContext<(scope?: string) => void>(() => window.print());

export function CreatorPlatformTabs({ panels, initialAccountId, options, notice, printIndex }: {
  panels: Array<{ id: string; label: ReactNode; status: string; toolbar?: ReactNode; content: ReactNode }>;
  initialAccountId: string;
  options: ReactNode;
  notice?: ReactNode;
  printIndex: ReactNode;
}) {
  const id = useId();
  const [selected, setSelected] = useState(initialAccountId);
  const [printScope, setPrintScope] = useState<string>();
  const printRoot = useRef<HTMLDivElement>(null);
  const printing = useRef(false);
  const active = panels.find(panel => panel.id === selected);
  const tabId = (account: string) => id + "-tab-" + account;
  const panelId = (account: string) => id + "-panel-" + account;

  useEffect(() => {
    const reset = () => setPrintScope(undefined);
    window.addEventListener("afterprint", reset);
    return () => window.removeEventListener("afterprint", reset);
  }, []);

  async function print(scope?: string) {
    if (printing.current) return;
    printing.current = true;
    let timeout: number | undefined;
    try {
      flushSync(() => setPrintScope(scope));
      const images = Array.from(printRoot.current?.querySelectorAll<HTMLImageElement>(
        ':scope > header img[alt="Thinkway"], :is([data-report-status="saved"],[data-report-status="profile"]):not([data-skip-print]) img'
      ) ?? []).filter(image => !image.closest(`.${styles.contentRail} > :nth-child(n+7), details:not([open]), .${styles.sticky}`));
      for (const image of images) image.loading = "eager";
      await Promise.race([
        Promise.allSettled([document.fonts.ready, ...images.map(image => image.decode())]),
        new Promise<void>(resolve => { timeout = window.setTimeout(resolve, 3500); }),
      ]);
      window.print();
    } finally {
      window.clearTimeout(timeout);
      printing.current = false;
    }
  }

  return <div ref={printRoot} data-analytics-print data-single-platform={printScope || undefined}>
    <header className={styles.report}>
      <div className={styles.heroBar}>
        <div><a href="/discovery">Discovery</a><span aria-hidden="true"> / </span><strong>Profile Analytics</strong></div>
        <div className={styles.headerActions}>{active?.toolbar}</div>
      </div>
      {panels.length > 1 && <div data-platform-switcher>
        <label className={styles.caption}>Platform{" "}
          <select className={styles.outlineButton} value={selected} onChange={event => setSelected(event.target.value)}>
            {options}
          </select>
        </label>
        <div role="tablist" aria-label="Creator platforms" data-creator-tabs>
        {panels.map((tab, index) => <button key={tab.id} type="button" role="tab" id={tabId(tab.id)}
          className={styles.outlineButton} aria-controls={panelId(tab.id)} aria-selected={tab.id === selected}
          tabIndex={tab === (active ?? panels[0]) ? 0 : -1} onClick={() => setSelected(tab.id)}
          onKeyDown={event => {
            const rtl = getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
            const delta = event.key === "ArrowRight" ? rtl : event.key === "ArrowLeft" ? -rtl : 0;
            if (!delta && event.key !== "Home" && event.key !== "End") return;
            event.preventDefault();
            const next = event.key === "Home" ? 0 : event.key === "End" ? panels.length - 1
              : (index + delta + panels.length) % panels.length;
            setSelected(panels[next].id);
            document.getElementById(tabId(panels[next].id))?.focus();
          }}>{tab.label}</button>)}
        </div>
      </div>}
      {notice}
      {!printScope && (panels.length > 1 || panels.every(panel => panel.status === "missing" || panel.status === "unavailable")) && printIndex}
    </header>
    <ReportPrint.Provider value={print}>
      <div>
      {panels.map(panel => <div key={panel.id} role={selected ? "tabpanel" : undefined} id={panelId(panel.id)}
        aria-labelledby={selected ? tabId(panel.id) : undefined} tabIndex={selected ? 0 : undefined}
        data-inactive={Boolean(selected && panel.id !== selected)} data-report-status={panel.status}
        data-skip-print={printScope && panel.id !== printScope ? true : undefined}>
        {panel.content}
      </div>)}
      </div>
    </ReportPrint.Provider>
  </div>;
}

export function ReportMenu({ href, accountId, children }: { href: string; accountId?: string; children: ReactNode }) {
  const print = useContext(ReportPrint);
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(timer);
  }, [toast]);
  return <><details data-report-options onToggle={event => {
      if (event.currentTarget.open) event.currentTarget.querySelector("button")?.focus({ preventScroll: true });
    }}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }}
    onKeyDown={event => {
      const menu = event.currentTarget;
      if (event.key === "Escape") {
        menu.open = false;
        menu.querySelector("summary")?.focus();
      }
      if (menu.open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();
        const items = [...menu.querySelectorAll("button")];
        const current = items.findIndex(item => item === event.target);
        items[(current + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
      }
    }}
    onClick={async event => {
      const button = (event.target as Element).closest<HTMLElement>("[data-report-action]");
      if (!button) return;
      const details = event.currentTarget;
      details.open = false;
      details.querySelector("summary")?.focus({ preventScroll: true });
      if (button.dataset.reportAction !== "copy") {
        print(button.dataset.reportAction === "selected" ? accountId : undefined);
        return;
      }
      try {
        await navigator.clipboard.writeText(new URL(href, location.origin).href);
        setToast("Link copied");
      } catch {
        setToast("Couldn’t copy the link. Try again.");
      }
    }}>
    {children}
  </details>{toast && createPortal(<div role="status" className={styles.toast}>{toast}</div>, document.body)}</>;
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
    onError={event => { event.currentTarget.style.visibility = "hidden"; }} />;
}

export function ThumbnailImage({ url, eager }: { url: string | null; eager: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string>();
  return url && failedUrl !== url
    ? <img src={url} loading={eager ? "eager" : "lazy"} referrerPolicy="no-referrer" alt="" onError={() => setFailedUrl(url)} />
    : <span className={styles.thumbnailFallback}><ImageIcon aria-hidden="true" size={18} /><span>Preview unavailable</span></span>;
}
