import type { CSSProperties } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { object } from "@/lib/profile-analytics/normalize";
import { DonutInspector, FollowerSegments, HistoryInspector, PriceColumns } from "./chart-inspector";
import { PriceFeedback } from "./report-controls";
import { fullDistributionUnit, percentagePoints, readPercentUnit, type PercentUnit } from "./percent";
import styles from "./report.module.css";

type Point = { label: string; value: number; displayValue?: string; count?: number };
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 2 });
const precise = new Intl.NumberFormat("en", { maximumFractionDigits: 6 });
const indexFormat = new Intl.NumberFormat("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function number(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
export const formatMetric = (value: unknown) => number(value) ? compact.format(value) : "—";
export const formatPoint = (value: number) => precise.format(value);

export function reportPercent(value: number, digits = 1) {
  if (value > 0 && value < .05) return "<0.1%";
  return value.toFixed(digits) + "%";
}

export function toPoints(raw: unknown, key = "value"): Point[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(object).flatMap(row => {
    const label = row.name ?? row.code ?? row.gender ?? row.age_range;
    const value = row[key];
    return typeof label === "string" && number(value) && value >= 0 ? [{ label, value }] : [];
  });
}

export function groupPoints(raw: unknown, key: string): Point[] {
  const grouped = new Map<string, number>();
  if (Array.isArray(raw)) for (const item of raw.map(object)) {
    const label = item[key];
    const value = item.value;
    if (typeof label === "string" && number(value) && value >= 0) grouped.set(label, (grouped.get(label) ?? 0) + value);
  }
  return [...grouped].map(([label, value]) => ({ label, value }));
}

export function sharePoints(points: Point[], options: { unit?: unknown; full?: boolean; fallback?: PercentUnit } = {}): Point[] {
  const unit = readPercentUnit(options.unit)
    ?? (options.full ? fullDistributionUnit(points.map(point => point.value)) : undefined)
    ?? options.fallback
    ?? "percentage_points";
  return points.map(point => {
    const value = percentagePoints(point.value, unit);
    return { ...point, value, displayValue: reportPercent(value) };
  });
}

const other = (label: string) => /^others?$/i.test(label);

export function rankPoints(points: Point[]) {
  return [...points].sort((a,b) => Number(other(a.label)) - Number(other(b.label)) || b.value - a.value);
}

export function RankedBars({ title, points, printLimit = 10, amber = false }: {
  title: string; points: Point[]; printLimit?: 6 | 10; amber?: boolean;
}) {
  if (!points.length) return <p className={styles.empty}>No breakdown available.</p>;
  const maximum = Math.max(...points.map(item => item.value), .000001);
  const sorted = rankPoints(points);
  return <div tabIndex={0} aria-label={title} role="group" className={styles.rankScroller}
    data-print-limit={printLimit} style={amber ? { "--rank-fill": "var(--amber)" } as CSSProperties : undefined}>
    <ol className={styles.ranked}>{sorted.map(({label,value,displayValue}, index) => <li key={label + index}>
      <div><span>{!other(label) && <small>{index + 1}</small>}{label}</span><strong>{displayValue ?? indexFormat.format(value)}</strong></div>
      <i aria-hidden="true"><b style={{ "--fill": (value > 0 ? Math.max(1.5, value / maximum * 100) : 0) + "%" } as CSSProperties} /></i>
    </li>)}</ol>
  </div>;
}

const series: Record<string,string> = {
  male: "var(--blue)", female: "var(--amber)", other: "var(--neutral)", others: "var(--neutral)",
  positive: "var(--green)", negative: "var(--red)", neutral: "var(--neutral)",
  real: "var(--blue)", "real followers": "var(--blue)", "mass followers": "var(--blue-mid)",
  suspicious: "var(--amber)", "suspicious followers": "var(--amber)", influencers: "var(--neutral)",
};
const displayLabel = (label: string) => label.replaceAll("_", " ").replace(/^./, first => first.toUpperCase());
const seriesColor = (label: string, i: number) => series[displayLabel(label).toLowerCase()] ?? ["var(--blue)", "var(--amber)", "var(--neutral)", "var(--blue-mid)"][i % 4];

export function DistributionDonut({ title, points }: { title: string; points: Point[] }) {
  if (!points.length) return <p className={styles.empty}>No breakdown available.</p>;
  return <DonutInspector title={title} slices={points.map(({label,value,displayValue,count},i) =>
    ({ label: displayLabel(label), value, displayValue: displayValue ?? reportPercent(value), color: seriesColor(label,i), count }))} />;
}

export function FollowerTypes({ points }: {points: Point[]}) {
  if (!points.length) return <p className={styles.empty}>Follower types are unavailable for this snapshot.</p>;
  return <FollowerSegments slices={points.map(({label,value,displayValue},i) => ({
    label: displayLabel(label), value, displayValue: displayValue ?? reportPercent(value), color: seriesColor(label,i),
  }))} />;
}

export function Columns({ title, points }: { title: string; points: Point[] }) {
  if (!points.length) return <p className={styles.empty}>No breakdown available.</p>;
  const max = Math.max(...points.map(point => point.value), .000001);
  const format = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
  const dense = points.length > 8;
  return <div>
    <div role="group" aria-label={title} className={styles.columns} data-dense={dense}
      style={{ "--column-count": points.length } as CSSProperties}>
      {points.map(({label,value,displayValue},index) => {
        const reading = displayValue ? (value > 0 && value < .05 ? "<0.1%" : format.format(value) + "%") : formatPoint(value);
        return <button type="button" key={label + index} className={styles.column}
          aria-label={label + ": " + reading} data-peak={value === max}>
          <span className={styles.columnTrack}><i style={{ "--column-height": value / max * 88 + "%" } as CSSProperties}>
            <strong>{reading}</strong></i></span>
          <span>{label}</span>
        </button>;
      })}
    </div>
    {dense && <div className={styles.printOnly + " " + styles.printColumnRanks}><RankedBars title={title} points={points} /></div>}
  </div>;
}

export function HistoryLine({ label, history, metric }: { label: string; history: unknown; metric: string }) {
  const entries = new Map<string, number>();
  if (Array.isArray(history)) for (const raw of history) {
    const row = object(raw);
    const value = row[metric];
    if (typeof row.month === "string" && number(value) && value >= 0) entries.set(row.month, value);
  }
  const points = [...entries].sort(([a],[b]) => a.localeCompare(b));
  const values = points.map(([, value]) => value);
  const low = values.length ? Math.min(...values) : 0;
  const high = values.length ? Math.max(...values) : 0;
  const span = high - low || Math.max(high, 1) * .1;
  const tickTarget = span / 4;
  const base = 10 ** Math.floor(Math.log10(tickTarget));
  const step = base * ([1, 2, 2.5, 5, 10].find(value => base * value >= tickTarget) ?? 10);
  const min = Math.max(0, Math.floor(low / step) * step);
  const max = Math.max(min + step, Math.ceil(high / step) * step);
  const tickCount = Math.round((max - min) / step) + 1;
  const tickFormat = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: span / Math.max(1, high) < .15 ? 3 : 2 });
  const monthFormat = (month: string, year: boolean) => {
    const match = month.match(/^\d{4}-(0[1-9]|1[0-2])/);
    return match ? new Intl.DateTimeFormat("en", { month: "short", year: year ? "numeric" : undefined, timeZone: "UTC" })
      .format(new Date(match[0] + "-01T00:00:00Z")) : month;
  };
  return <HistoryInspector label={label} unit={metric === "average_likes" ? "likes" : metric === "subscriber_count" ? "subscribers" : "followers"}
    points={points.map(([month,value]) => ({ month, value, displayValue: formatPoint(value),
      shortMonth: monthFormat(month,false), displayMonth: monthFormat(month,true), y: (max - value) / (max - min) * 100 }))}
    ticks={Array.from({ length: tickCount }, (_, i) => tickFormat.format(max - i * step))} />;
}

export function PriceChart({ pricing, explanations }: { pricing: unknown; explanations: unknown }) {
  const { currency, post_type } = object(pricing);
  if (typeof currency !== "string" || !/^[A-Z]{3}$/i.test(currency)) return <p className={styles.unavailable}>Pricing is unavailable for this snapshot.</p>;
  const format = new Intl.NumberFormat("en", { style: "currency", currency, notation: "compact", maximumFractionDigits: 2 });
  const exact = new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 6 });
  const ranges = Object.entries(object(post_type)).flatMap(([label, value]) => {
    const {min,max} = object(value);
    return number(min) && number(max) && min >= 0 && max >= min ? [{
      label: displayLabel(label), min, max, display: format.format(min) + "–" + format.format(max),
      exact: exact.format(min) + " to " + exact.format(max),
    }] : [];
  });
  if (!ranges.length) return <p className={styles.unavailable}>Pricing is unavailable for this snapshot.</p>;
  const maximum = Math.max(...ranges.map(range => range.max));
  const minimum = Math.min(...ranges.map(range => range.min));
  const target = Math.max(1, maximum / 4);
  const power = 10 ** Math.floor(Math.log10(target));
  const tick = ([1, 2, 2.5, 5, 10].find(value => value * power >= target) ?? 10) * power;
  const scale = 4 * tick;
  const entries = Object.entries(object(explanations)).flatMap(([key, entry]) => {
    const detail = object(entry);
    const desc = typeof entry === "string" ? entry : detail.description;
    return typeof desc === "string" && desc ? [{ key, title: typeof detail.title === "string" ? detail.title : displayLabel(key), desc }] : [];
  });
  return <article className={styles.pricePanel}>
    <div className={styles.explanations}>
      <span className={styles.caption}>Estimated price per post, {currency}</span> <span className={styles.betaPill}>Beta</span>
      <strong className={styles.priceTotal} title={exact.format(minimum) + " to " + exact.format(maximum)}>{format.format(minimum)}–{format.format(maximum)}</strong>
      <p className={styles.caption}>Based on followers, engagement and audience data. Actual fees depend on negotiation.</p>
      {entries.length > 0 && <><h3>What moves the estimate</h3><ul>{entries.map(({key,title,desc}) =>
        <li key={key}><span><strong>{title}</strong> {desc}</span></li>)}</ul></>}
    </div>
    <div className={styles.priceChart}><PriceFeedback
      prompt={<>Is this estimate useful?
        <button type="button" aria-label="Yes, useful"><ThumbsUp size={15} /></button>
        <button type="button" aria-label="No, not useful"><ThumbsDown size={15} /></button>
      </>} confirmation={<span role="status">Thanks, your feedback helps tune the estimate.</span>} />
      <PriceColumns ranges={ranges} scale={scale} ticks={[4,3,2,1,0].map(i => format.format(i * scale / 4))} />
    </div>
  </article>;
}
