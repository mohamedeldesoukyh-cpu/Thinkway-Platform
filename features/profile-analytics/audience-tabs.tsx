"use client";

import { useId, useState, type ReactNode } from "react";
import styles from "./report.module.css";

export function AudienceTabs({ items, name }: { name: string; items: Array<{ label: string; chart: ReactNode }> }) {
  const [active, setActive] = useState(0);
  const id = useId();
  if (!items.length) return null;
  return <div className="space-y-3">
    <div role="tablist" aria-label={name} className={styles.tabs}>
      {items.map(({ label }, index) => <button key={label} type="button" role="tab" id={id + "-tab-" + index}
        aria-controls={id + "-panel-" + index} aria-selected={index === active} tabIndex={index === active ? 0 : -1}
        className={styles.tab}
        onClick={() => setActive(index)}
        onKeyDown={event => {
          const delta = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
          if (!delta && event.key !== "Home" && event.key !== "End") return;
          event.preventDefault();
          const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (active + delta + items.length) % items.length;
          setActive(next);
          document.getElementById(id + "-tab-" + next)?.focus();
        }}>{label}</button>)}
    </div>
    {items.map(({ label, chart }, index) => <div key={label} role="tabpanel" id={id + "-panel-" + index}
      aria-labelledby={id + "-tab-" + index} className={styles.tabPanel} hidden={index !== active}><h4 className={styles.printLabel}>{label}</h4>{chart}</div>)}
  </div>;
}
