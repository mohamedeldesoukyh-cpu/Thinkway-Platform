"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Download, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import styles from "./report.module.css";

export function ReportNavigation({ sections, name, reportHref }: { sections: ReadonlyArray<readonly [string, string]>; name: string; reportHref: string }) {
  const [active, setActive] = useState(sections[0]?.[0]);
  const [compact, setCompact] = useState(false);
  const navigation = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const elements = sections.flatMap(([id]) => {
      const node = document.getElementById(id);
      return node ? [node] : [];
    });
    function update() {
      const first = elements[0];
      const visible = [...elements].reverse().find(element => element.getBoundingClientRect().top <= 210);
      if (first) setActive((visible ?? first).id);
      const header = navigation.current?.previousElementSibling;
      const scrollParent = navigation.current?.closest("main");
      if (header) setCompact(header.getBoundingClientRect().bottom < (scrollParent?.getBoundingClientRect().top ?? 0));
    }
    update();
    window.addEventListener("scroll", update, { capture: true, passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [sections]);
  return <div ref={navigation} className={styles.sticky}>
    {compact && <div className={styles.compactHeader}><strong>{name}</strong><ExportReport reportHref={reportHref} /></div>}
    <nav className={styles.navigation} aria-label="Analytics sections">
    {sections.map(([id, title]) => <a key={id} href={"#" + id} aria-current={active === id ? "location" : undefined}>{title}</a>)}
    </nav></div>;
}

export function ContentRail({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  const rail = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({start: true, end: true});
  useEffect(() => {
    const element = rail.current;
    if (!element) return;
    function update() {
      if (!element) return;
      const offset = Math.abs(element.scrollLeft);
      setEdges({ start: offset <= 1, end: offset + element.clientWidth >= element.scrollWidth - 2 });
    }
    const resize = new ResizeObserver(update);
    resize.observe(element);
    element.addEventListener("scroll", update, { passive: true });
    update();
    return () => { resize.disconnect(); element.removeEventListener("scroll", update); };
  }, []);
  function advance(direction: number) {
    const element = rail.current;
    if (!element) return;
    const rtl = getComputedStyle(element).direction === "rtl" ? -1 : 1;
    element.scrollBy({ left: direction * rtl * Math.max(230, element.clientWidth * .75),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  return <div className={styles.contentGroup}>
    <div className={styles.groupHeading}><h3>{title}</h3><div className={styles.railButtons}>
      <Button variant="outline" size="icon-sm" type="button" aria-controls={id} aria-label={"Previous " + title.toLowerCase()} disabled={edges.start} onClick={() => advance(-1)}><ChevronLeft /></Button>
      <Button variant="outline" size="icon-sm" type="button" aria-controls={id} aria-label={"Next " + title.toLowerCase()} disabled={edges.end} onClick={() => advance(1)}><ChevronRight /></Button>
    </div></div>
    <div id={id} ref={rail} className={styles.contentRail} aria-label={title} tabIndex={0}>{children}</div>
  </div>;
}

export function ExportReport({reportHref}:{reportHref:string}) {
  const [copied,setCopied] = useState(false);
  async function copy() {
    try {
      const current = new URL(reportHref, window.location.origin);
      current.hash = "";
      await navigator.clipboard.writeText(current.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button type="button" variant="outline">Report options <ChevronDown aria-hidden="true" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuItem onSelect={() => void copy()}>{copied ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />}
        {copied ? "Link copied" : "Copy saved report link"}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => requestAnimationFrame(() => window.print())}>
        <Download aria-hidden="true" /> Save as PDF
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
