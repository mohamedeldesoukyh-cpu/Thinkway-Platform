import type { ReactNode } from "react";

const numbers = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
export function amount(value: number | null | undefined) {
  return value == null ? "—" : numbers.format(value);
}

const dates = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
export function timestamp(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) ? dates.format(date) + " UTC" : "—";
}

export function Card({ title, children, className = "", id }: { title?: string; children: ReactNode; className?: string; id?: string }) {
  return <section id={id} className={"dcc-card " + className}>
    {title && <h2>{title}</h2>}{children}
  </section>;
}

export function Status({ children, tone = "neutral" }: { children: ReactNode; tone?: "good" | "warning" | "neutral" }) {
  return <span className="dcc-status" data-tone={tone}>{children}</span>;
}

export function Meter({ value, label }: { value: number | null; label: string }) {
  return value == null
    ? <div className="dcc-meter-empty" role="img" aria-label={label + " unavailable"} />
    : <progress className="dcc-meter" aria-label={label} aria-valuetext={amount(value) + "% utilized"} max={100} value={Math.max(0, Math.min(100, value))} />;
}

export function Metric({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return <div className="dcc-metric"><span>{label}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</div>;
}

export function Notice({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="dcc-notice">
    <div><strong>{title}</strong>{children && <p>{children}</p>}</div>{action}
  </div>;
}
