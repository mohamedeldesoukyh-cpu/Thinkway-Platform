"use client";

import { useState } from "react";
import styles from "./report.module.css";

type HistoryPoint = { x:number; y:number; month:string; displayMonth:string; value:number; displayValue:string; showLabel:boolean };

export function HistoryInspector({label, points, ticks}: {
  label: string; points: HistoryPoint[]; ticks: string[];
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const current = activeIndex == null ? null : points[activeIndex];
  return <>
    <div className={styles.chartReadout} aria-live="polite">
      {current ? <><strong>{current.displayValue}</strong><span>{current.displayMonth}</span></>
        : <><strong>{points.at(-1)?.displayValue}</strong><span>Latest observation</span></>}
    </div>
    <svg viewBox="0 0 565 220" className={styles.line} role="group" aria-label={label + " chart"}
      onPointerLeave={() => setActiveIndex(null)}>
      {ticks.map((tick,i) => <g key={i}><line x1="57" x2="535" y1={28+i*37} y2={28+i*37} />
        <text x="3" y={32+i*37}>{tick}</text></g>)}
      <polyline points={points.map(p => p.x + "," + p.y).join(" ")} />
      {current && <line className={styles.crosshair} x1={current.x} x2={current.x} y1="28" y2="175" />}
      {points.map((point, i) => <g key={point.month+i}>
        <circle cx={point.x} cy={point.y} r={i===activeIndex ? 7 : 4} aria-hidden="true" />
        <circle cx={point.x} cy={point.y} r="16" className={styles.chartTarget} role="button" tabIndex={0}
          aria-label={point.displayMonth + " · " + point.displayValue}
          onPointerEnter={() => setActiveIndex(i)} onFocus={() => setActiveIndex(i)} onBlur={() => setActiveIndex(null)}
          onClick={() => setActiveIndex(i)} onKeyDown={event => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setActiveIndex(i); }
            if (event.key === "Escape") setActiveIndex(null);
          }} />
        {point.showLabel && <text x={point.x} y="199" textAnchor="middle">{point.displayMonth}</text>}
      </g>)}
    </svg>
  </>;
}

type Slice = {label:string; value:number; displayValue:string; color:string; from:number; to:number};

export function DonutInspector({title,slices}: {title:string; slices:Slice[]}) {
  const [chosen,setChosen] = useState<number | null>(null);
  const active = chosen == null ? null : slices[chosen];
  const gradient = slices.some(slice => slice.to>slice.from)
    ? "conic-gradient(" + slices.map((slice,index) => (active && index!==chosen ? "var(--muted)" : slice.color) + " " + slice.from + "% " + slice.to + "%").join(",") + ")" : undefined;
  return <figure className={styles.donut} aria-label={title}>
    <div className={styles.donutRing} aria-hidden="true" style={gradient ? {background:gradient} : undefined}>
      <div className={styles.donutReadout}><strong>{active ? active.displayValue : slices.length}</strong>
        <span>{active ? active.label : "Groups"}</span></div>
    </div>
    <ul className={styles.legend}>{slices.map((item,index) => <li key={item.label+index}>
      <button type="button" aria-pressed={index === chosen} onClick={() => setChosen(index===chosen ? null : index)}>
        <i style={{background:item.color}} aria-hidden="true" /><span><strong>{item.displayValue}</strong><small>{item.label}</small></span>
      </button>
    </li>)}</ul>
  </figure>;
}
