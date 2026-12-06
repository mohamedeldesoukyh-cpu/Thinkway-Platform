"use client";

import { ChevronDownIcon } from "lucide-react";
import type { VendorIoRow } from "@/features/io/types";
import { formatIoDate, vendorIoPaymentDate } from "@/lib/io/vendor-io-dates";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

function DateValue({ date, kind }: { date: string; kind: "actual" | "scheduled" | null }) {
  return <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-start", gap: 4, whiteSpace: "nowrap" }}>
    {kind && <span style={{ padding: "1px 6px", borderRadius: 4, fontSize: 10, lineHeight: "16px", fontWeight: 600,
      color: kind === "actual" ? "#166534" : "#1e40af", background: kind === "actual" ? "#dcfce7" : "#eff6ff" }}>
      {kind === "actual" ? "Actual" : "Scheduled"}
    </span>}
    <span className="text-sm tabular-nums">{formatIoDate(date)}</span>
  </span>;
}

export function VendorIoPublishingCell({ row }: { row: VendorIoRow }) {
  const dates = row.publishing_dates ?? [];
  if (!dates.length) return <span className="text-muted-foreground" aria-label="Publishing date not set">—</span>;
  if (dates.length === 1) return <span title={dates[0].label}><DateValue date={dates[0].date} kind={dates[0].kind} /></span>;
  return <Popover>
    <PopoverTrigger asChild><button type="button" className="rounded-md border border-border bg-background px-2 py-1.5 text-sm text-primary"
      style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 36 }} aria-label={`View ${dates.length} publishing dates for ${row.influencer_name}`}>
      {dates.length} dates<ChevronDownIcon size={13} aria-hidden="true" />
    </button></PopoverTrigger>
    <PopoverContent align="start" style={{ width: 310, maxWidth: "calc(100vw - 32px)", maxHeight: "60vh", overflowY: "auto", padding: 14 }}>
      <p className="mb-3 text-sm font-semibold">Publishing dates</p>
      <ul style={{ display: "grid", gap: 12 }}>
        {dates.map((item, index) => <li key={`${item.kind}-${item.date}-${index}`} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
          <span className="text-xs text-muted-foreground" style={{ overflowWrap: "anywhere" }}>{item.label || "Deliverable"}</span>
          <DateValue date={item.date} kind={item.kind} />
        </li>)}
      </ul>
    </PopoverContent>
  </Popover>;
}

export function VendorIoPaymentDateCell({ row, terms, showReason = false }: { row: VendorIoRow; terms?: string; showReason?: boolean }) {
  const payment = vendorIoPaymentDate(row, terms);
  return <div title={payment.reason} style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 5 }}>
    {payment.date && <span style={{ padding: "1px 6px", borderRadius: 4, fontSize: 10, lineHeight: "16px", fontWeight: 600, color: "#475569", background: "#f1f5f9" }}>{payment.kind === "scheduled" ? "Estimated" : "Calculated"}</span>}
    {payment.date ? <DateValue date={payment.date} kind={null} /> : <span className="text-muted-foreground" aria-label="Payment date unavailable">—</span>}
    {showReason && <p className="text-xs text-muted-foreground" style={{ lineHeight: 1.5 }}>{payment.reason}</p>}
  </div>;
}
