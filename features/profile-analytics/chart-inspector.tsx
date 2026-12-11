"use client";

import { useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Entrance } from "./report-controls";
import styles from "./report.module.css";

type HistoryPoint = { month: string; shortMonth: string; displayMonth: string; value: number; displayValue: string; y: number };
type Breakdown = { label: string; value: number; displayValue: string; color: string; count?: number };
type Range = { label: string; min: number; max: number; display: string; exact: string };

const exact = new Intl.NumberFormat("en", { maximumFractionDigits: 6 });

export function HistoryInspector({ label, unit, points, ticks }: {
  label: string; unit: string; points: HistoryPoint[]; ticks: string[];
}) {
  const [index, setIndex] = useState(points.length - 1);
  const [pointer, setPointer] = useState(false);
  const [focused, setFocused] = useState(false);
  const id = useId();
  const plot = useRef<HTMLDivElement>(null);
  const selectedIndex = Math.min(index, points.length - 1);
  const selected = points[selectedIndex];
  const previous = points[selectedIndex - 1];
  const step = selected && previous ? selected.value - previous.value : null;
  const x = (i: number) => points.length > 1 ? i * 100 / (points.length - 1) : 50;
  const path = points.map(({y}, i) => x(i) + "," + y).join(" ");
  const titleId = id + "-title";

  function keyboard(event: KeyboardEvent) {
    const next = { Home: 0, End: points.length - 1, ArrowLeft: selectedIndex - 1, ArrowRight: selectedIndex + 1 }[event.key];
    if (next == null) return;
    event.preventDefault();
    setIndex(Math.max(0, Math.min(points.length - 1, next)));
  }

  return <Entrance className={styles.panel}>
    <div className={styles.panelHead}>
      <div><h3 id={titleId}>{label}</h3><p className={styles.caption}>{unit === "likes" ? "Average per post" : "Total at month end"}</p></div>
      {selected && <div className={styles.chartReadout} aria-live="polite">
        <strong>{selected.displayValue}</strong><span>{selected.displayMonth} {unit}</span>
        {step != null && previous && <small>{step < 0 ? "−" : step > 0 ? "+" : ""}{exact.format(Math.abs(step))} on {previous.shortMonth}</small>}
      </div>}
    </div>
    {!selected ? <p className={styles.empty}>Growth history isn’t available for this snapshot.</p> : <>
      <div ref={plot} className={styles.historyPlot} tabIndex={0} role="img"
        aria-label={label + ": " + points.map(point => point.displayMonth + " " + point.displayValue).join(", ")}
        onPointerDown={event => {
          const rect = plot.current?.getBoundingClientRect();
          if (rect) setIndex(Math.round(Math.max(0, Math.min(1, (event.clientX - rect.left - 44) / Math.max(1, rect.width - 56))) * (points.length - 1)));
        }}
        onPointerMove={event => {
          if (event.pointerType !== "mouse") return;
          const rect = plot.current?.getBoundingClientRect();
          if (rect) setIndex(Math.round(Math.max(0, Math.min(1, (event.clientX - rect.left - 44) / Math.max(1, rect.width - 56))) * (points.length - 1)));
          setPointer(true);
        }}
        onPointerLeave={() => setPointer(false)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onKeyDown={keyboard}>
        <div className={styles.historyTicks} aria-hidden="true">{ticks.map((tick,i) => <span key={i}>{tick}</span>)}</div>
        <div className={styles.historyGraph} aria-hidden="true" style={{ "--tick-spacing": 100 / (ticks.length - 1) + "%" } as CSSProperties}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <defs><linearGradient id={id + "-fade"} x1="0" y1="0" x2="0" y2="100%" gradientUnits="userSpaceOnUse">
              <stop stopColor="var(--blue)" stopOpacity=".1" /><stop offset="100%" stopColor="var(--blue)" stopOpacity="0" />
            </linearGradient></defs>
            {points.length > 1 && <>
              <polygon className={styles.chartArea} points={"0,100 " + path + " 100,100"} fill={"url(#" + id + "-fade)"} />
              <polyline className={styles.chartLine} pathLength="1" points={path} vectorEffect="non-scaling-stroke" />
            </>}
          </svg>
          {(pointer || focused) && <i className={styles.crosshair} style={{ left: x(selectedIndex) + "%" }} />}
          {points.map((point,i) => <i key={point.month} className={styles.chartDot} data-selected={i === selectedIndex}
            style={{ left: x(i) + "%", top: point.y + "%", "--dot-delay": .2 + i * .25 + "s" } as CSSProperties} />)}
        </div>
      </div>
      {points.length === 1 && <p className={styles.caption}>Only one month available</p>}
      <div className={styles.monthButtons} aria-label="Select month" onKeyDown={keyboard}>
        {points.map((point,i) => <button type="button" key={point.month} aria-pressed={i === selectedIndex}
          aria-label={point.displayMonth + ", " + point.displayValue} onClick={() => setIndex(i)}>{point.shortMonth}</button>)}
      </div>
      <div className={styles.printTimes} aria-hidden="true">{points.map(point => <span key={point.month}>{point.shortMonth}</span>)}</div>
    </>}
  </Entrance>;
}

export function DonutInspector({ title, slices, center, centerOnly }: {
  title: string; slices: Breakdown[]; center?: { value: string; label: string }; centerOnly?: boolean;
}) {
  const [chosen, setChosen] = useState<number | null>(null);
  const active = chosen == null ? null : slices[chosen];
  const circumference = 2 * Math.PI * 57;
  const segmented = slices.filter(slice => slice.value > 0).length > 1;
  let offset = 0;
  return <Entrance className={styles.donut}>
    <div className={styles.donutRing} aria-hidden="true">
      <svg viewBox="0 0 150 150">
        <circle cx="75" cy="75" r="57" fill="none" stroke="var(--track)" strokeWidth="14" />
        {slices.map((slice,i) => {
          const length = slice.value / 100 * circumference;
          const past = offset;
          offset += length;
          return length > 0 && <circle key={i} cx="75" cy="75" r="57" fill="none" stroke={slice.color}
            strokeWidth={chosen === i ? 20 : 14} opacity={active && chosen !== i ? .3 : 1}
            strokeDashoffset={-past} className={styles.donutArc}
            style={{ "--arc": Math.max(0, length - (segmented ? 2 : 0)) + " " + circumference } as CSSProperties} />;
        })}
      </svg>
      <div className={styles.donutReadout}><strong>{active?.displayValue ?? center?.value ?? slices[0]?.displayValue}</strong>
        <span>{active?.label ?? center?.label ?? slices[0]?.label}</span></div>
    </div>
    {!centerOnly && <ul className={styles.legend} aria-label={title}>{slices.map((item,i) => <li key={i}>
      <button type="button" aria-pressed={i === chosen} onClick={() => setChosen(i === chosen ? null : i)}>
        <i style={{ background: item.color }} aria-hidden="true" /><span>{item.label}
          {item.count != null && <small> {exact.format(item.count)} comments</small>}</span><strong>{item.displayValue}</strong>
      </button>
    </li>)}</ul>}
  </Entrance>;
}

export function FollowerSegments({ slices }: { slices: Breakdown[] }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const toggle = (i: number) => setChosen(i === chosen ? null : i);
  return <Entrance>
    <div className={styles.segments} role="group" aria-label="Follower types chart">
      {slices.map((slice,i) => slice.value > 0 && <button key={i} type="button" aria-label={slice.label + ": " + slice.displayValue}
        aria-pressed={i === chosen} data-dim={chosen !== null && i !== chosen} onClick={() => toggle(i)}
        style={{ width: slice.value + "%", "--series": slice.color, "--series-delay": i * 120 + "ms" } as CSSProperties} />)}
    </div>
    <ul className={styles.segmentLegend}>{slices.map((slice,i) => <li key={i}><button type="button" aria-pressed={i === chosen}
      data-dim={chosen !== null && i !== chosen} onClick={() => toggle(i)}>
      <strong>{slice.displayValue}</strong><span><i style={{background: slice.color}} />{slice.label}</span>
    </button></li>)}</ul>
  </Entrance>;
}

export function PriceColumns({ ranges, ticks, scale }: { ranges: Range[]; ticks: string[]; scale: number }) {
  const [chosen, setChosen] = useState(0);
  return <Entrance>
    <div className={styles.pricePlot}>
      <div className={styles.priceTicks} aria-hidden="true">{ticks.map(tick => <span key={tick}>{tick}</span>)}</div>
      <div className={styles.ranges} role="group" aria-label="Estimated range by format">
        {ranges.map((range,i) => <button key={range.label} type="button" aria-pressed={i === chosen} aria-label={range.label + ", " + range.exact}
          onClick={() => setChosen(i)} style={{ "--price-top": (1 - range.max / scale) * 100 + "%",
            "--price-height": (range.max - range.min) / scale * 100 + "%", "--price-delay": i * 90 + "ms" } as CSSProperties}>
          <i /><em>{range.display}</em>
        </button>)}
      </div>
    </div>
    <div className={styles.priceLabels}>{ranges.map(range => <div key={range.label}><strong>{range.label}</strong><span>{range.display}</span></div>)}</div>
  </Entrance>;
}
