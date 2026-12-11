"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { moveReportTab } from "./report-controls";
import styles from "./report.module.css";

export function AudienceTabs({ items, name, title }: { name: string; title: ReactNode; items: Array<{ label: string; chart: ReactNode }> }) {
  const [active, setActive] = useState(0);
  const [revision, setRevision] = useState(0);
  const id = useId();
  const tabs = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const selected = tabs.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    const marker = knob.current;
    if (!selected || !marker) return;
    function layout() {
      if (!selected || !marker) return;
      marker.style.width = selected.offsetWidth + "px";
      marker.style.transform = "translateX(" + selected.offsetLeft + "px)";
    }
    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(selected);
    return () => observer.disconnect();
  }, [active]);
  function select(index: number) {
    if (index !== active) {
      setActive(index);
      setRevision(value => value + 1);
    }
  }

  return <>
    <div className={styles.panelHead}><h3 className={styles.smallTitle}>{title}</h3>
      <div ref={tabs} role="tablist" aria-label={name} className={styles.tabs}>
        <i ref={knob} className={styles.tabKnob} data-audience-tab-knob aria-hidden="true" />
        {items.map(({ label }, index) => <button key={label} type="button" role="tab" id={id + "-tab-" + index}
          aria-controls={id + "-panel-" + index} aria-selected={index === active} tabIndex={index === active ? 0 : -1}
          onClick={() => select(index)}
          onKeyDown={event => {
            const next = moveReportTab(event, active, items.length);
            if (next === undefined) return;
            event.preventDefault();
            select(next);
            document.getElementById(id + "-tab-" + next)?.focus();
          }}>{label}</button>)}
      </div>
    </div>
    {items.map(({ label, chart }, index) => <div key={label} role="tabpanel" id={id + "-panel-" + index}
      aria-labelledby={id + "-tab-" + index} className={styles.tabPanel} data-inactive={index !== active}>
      <h4 className={styles.printOnly}>{label}</h4><div key={index === active ? revision : "hidden"}>{chart}</div>
    </div>)}
  </>;
}
