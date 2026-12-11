"use client";

import { useId, useState, type ReactNode } from "react";
import { PlatformIcon } from "@/lib/performance/platform-icon";
import { ExportReport, PrintDate } from "./report-controls";
import styles from "./report.module.css";

const statusLabels = {
  saved: "Saved analytics",
  missing: "No saved analytics yet",
  unavailable: "Analytics temporarily unavailable",
};

export type CreatorReportPanel = {
  id: string;
  platform: string;
  label: string;
  handle: string;
  status: keyof typeof statusLabels;
  href: string;
  content: ReactNode;
};

export function CreatorReport({ name, panels, initialAccountId, platformsUnavailable }: {
  name: string;
  panels: CreatorReportPanel[];
  initialAccountId: string;
  platformsUnavailable: boolean;
}) {
  const id = useId();
  const [activeId, setActiveId] = useState(initialAccountId);
  const activeIndex = Math.max(0, panels.findIndex(panel => panel.id === activeId));
  const active = panels[activeIndex];
  if (!active) return null;

  return <div data-analytics-print>
    <header className={styles.report}>
      <div className={styles.heroBar}>
        <div><a href="/discovery">Discovery</a><span aria-hidden="true"> / </span><strong>Profile Analytics</strong></div>
        <ExportReport reportHref={active.href} />
      </div>
      <div className={styles.creatorHeading}>
        <p className={styles.printOnly}>Thinkway · Creator Analytics · Exported <PrintDate /></p>
        <h1>{name}</h1>
        {platformsUnavailable && <p role="status">Other linked platforms are temporarily unavailable.</p>}
      </div>
      <div className={styles.platformTabs} role="tablist" aria-label="Creator platforms">
        {panels.map((panel, index) => <button
          key={panel.id} type="button" role="tab" id={id + "-tab-" + panel.id}
          aria-controls={id + "-panel-" + panel.id} aria-selected={active.id === panel.id}
          tabIndex={active.id === panel.id ? 0 : -1} onClick={() => setActiveId(panel.id)}
          onKeyDown={event => {
            const rtl = getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
            const delta = event.key === "ArrowRight" ? rtl : event.key === "ArrowLeft" ? -rtl : 0;
            if (!delta && event.key !== "Home" && event.key !== "End") return;
            event.preventDefault();
            const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? panels.length - 1
              : (index + delta + panels.length) % panels.length;
            const nextId = panels[nextIndex].id;
            setActiveId(nextId);
            document.getElementById(id + "-tab-" + nextId)?.focus();
          }}>
          <PlatformIcon platform={panel.platform} size="xs" variant="logo" />
          <span><strong>{panel.label}{panel.handle && " · @" + panel.handle}</strong>
            <small>{statusLabels[panel.status]}</small></span>
        </button>)}
      </div>
      <div className={styles.printOnly + " " + styles.platformIndex}>
        <h2>Linked platforms</h2>
        <ul>{panels.map(panel => <li key={panel.id}>
          <strong>{panel.label}{panel.handle && " · @" + panel.handle}</strong> · {statusLabels[panel.status]}
        </li>)}</ul>
      </div>
    </header>
    {panels.map(panel => <div
      key={panel.id} role="tabpanel" id={id + "-panel-" + panel.id} aria-labelledby={id + "-tab-" + panel.id}
      tabIndex={0} className={styles.platformPanel} data-inactive={active.id !== panel.id} data-report-status={panel.status}>
      {panel.content}
    </div>)}
  </div>;
}
