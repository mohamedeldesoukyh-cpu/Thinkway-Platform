import { object } from "@/lib/profile-analytics/normalize";
import styles from "./report.module.css";
import { DonutInspector, HistoryInspector } from "./chart-inspector";
import { formatPercent, fullDistributionUnit, percentagePoints, readPercentUnit, type PercentUnit } from "./percent";

type Point = { label: string; value: number; displayValue?: string };
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 2 });
const precise = new Intl.NumberFormat("en", { maximumFractionDigits: 4 });
export function number(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
export const formatMetric = (value: unknown) => number(value) ? compact.format(value) : "—";
export const formatPoint = (value: number) => precise.format(value);
const color = (index: number) => "var(--chart-" + (index % 5 + 1) + ", var(--primary))";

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
  return [...grouped].map(([label, value]) => ({label, value}));
}

export function sharePoints(
  points: Point[],
  options: {unit?: unknown; full?: boolean; fallback?: PercentUnit} = {},
): Point[] {
  const unit = readPercentUnit(options.unit)
    ?? (options.full ? fullDistributionUnit(points.map(point => point.value)) : undefined)
    ?? options.fallback
    ?? "percentage_points";
  return points.map(point => ({
    ...point, value: percentagePoints(point.value, unit), displayValue: formatPercent(point.value, unit),
  }));
}

export function RankedBars({ title, points }: { title: string; points: Point[] }) {
  if (!points.length) return <p className={styles.empty}>No breakdown available.</p>;
  const maximum = Math.max(...points.map(item => item.value), .000001);
  return <ol className={styles.ranked} aria-label={title}>{[...points].sort((a,b) => b.value - a.value).map(({label,value,displayValue}, index) =>
    <li key={label + index}><div><span>{label}</span><strong>{displayValue ?? formatPoint(value)}</strong></div>
      <meter min={0} max={maximum} value={value} aria-label={label} />
    </li>)}</ol>;
}

export function DistributionDonut({ title, points }: { title: string; points: Point[] }) {
  if (!points.length) return <p className={styles.empty}>No breakdown available.</p>;
  const total = points.reduce((sum, point) => sum + point.value, 0);
  let offset = 0;
  const slices = points.map(({label,value,displayValue}, index) => {
    const from = offset;
    offset += total > 0 ? value / total * 100 : 0;
    return { label:label.replaceAll("_"," ").toLowerCase(), value, displayValue:displayValue ?? formatPoint(value), color:color(index), from, to:offset };
  });
  return <DonutInspector title={title} slices={slices} />;
}

export function Columns({ title, points }: { title: string; points: Point[] }) {
  if (!points.length) return <p className={styles.empty}>No breakdown available.</p>;
  const max = Math.max(...points.map(point => point.value), .000001);
  return <figure aria-label={title} className={styles.columns}>
    {points.map(({label,value,displayValue},index) => <div key={label + index} className={styles.column}>
      <strong>{displayValue ?? formatPoint(value)}</strong><div className={styles.columnTrack}><i style={{height: value / max * 100 + "%"}} /></div>
      <span>{label}</span>
    </div>)}
  </figure>;
}

export function HistoryLine({ label, history, metric }: { label: string; history: unknown; metric: string }) {
  if (!Array.isArray(history)) return null;
  const points = history.map(object).flatMap(row => {
    const value = row[metric];
    return typeof row.month === "string" && number(value) && value >= 0 ? [{month: row.month, value}] : [];
  }).sort((a,b) => a.month.localeCompare(b.month));
  if (!points.length) return null;
  const low = Math.min(...points.map(p => p.value));
  const high = Math.max(...points.map(p => p.value));
  const pad = (high - low || Math.max(high, 1) * .1) * .12;
  const min = Math.max(0, low - pad);
  const max = high + pad;
  const coords = points.map((point,index) => ({
    ...point,
    x: points.length > 1 ? 61 + index * 460 / (points.length - 1) : 290,
    y: 28 + (max - point.value) * 147 / (max - min),
  }));
  const monthLabel = (month: string) => /^\d{4}-\d{2}$/.test(month) && Number(month.slice(5)) >= 1 && Number(month.slice(5)) <= 12
    ? new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(month + "-01T00:00:00Z")) : month;
  return <figure className={styles.panel}><figcaption><h3>{label}</h3><p>Monthly trend</p></figcaption>
    <HistoryInspector label={label} points={coords.map((point,index) => ({
      ...point, displayMonth:monthLabel(point.month), displayValue:formatPoint(point.value),
      showLabel:coords.length<=7 || index%Math.ceil(coords.length/6)===0 || index===coords.length-1,
    }))} ticks={[0,1,2,3,4].map(i => compact.format(max-i*(max-min)/4))} />
    <details><summary>Monthly values</summary><ul className={styles.monthValues}>{points.map(({month,value},i) => <li key={month+i}>{monthLabel(month)} <strong>{formatPoint(value)}</strong></li>)}</ul></details>
  </figure>;
}

export function PriceChart({ pricing }: { pricing: unknown }) {
  const { currency, post_type } = object(pricing);
  if (typeof currency !== "string" || !/^[A-Z]{3}$/i.test(currency)) return null;
  const format = new Intl.NumberFormat("en", { style: "currency", currency, notation: "compact", maximumFractionDigits: 2 });
  const ranges = Object.entries(object(post_type)).flatMap(([label, value]) => {
    const {min,max} = object(value);
    return number(min) && number(max) && min >= 0 && max >= min ? [{label,min,max}] : [];
  });
  if (!ranges.length) return null;
  const maximum = Math.max(1, ...ranges.map(range => range.max));
  return <><strong className={styles.priceTotal}>{format.format(Math.min(...ranges.map(range => range.min)))} – {format.format(maximum)}</strong>
    <figure className={styles.ranges} aria-label="Estimated range by format">
      {ranges.map(({label,min,max}) => <div key={label}><div className={styles.rangeTrack} aria-hidden="true">
        <span style={{ bottom: min / maximum * 100 + "%", height: (max-min) / maximum * 100 + "%" }} />
      </div><span>{label.replaceAll("_"," ")}</span><strong>{format.format(min)} – {format.format(max)}</strong></div>)}
    </figure></>;
}
