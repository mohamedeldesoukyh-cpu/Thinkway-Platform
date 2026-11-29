import { CreatorAvatarImage } from "@/components/creator/creator-avatar-image";
import type { ConvertAssignmentPreviewRow } from "@/lib/services/campaigns/convert-quotation-to-assignments";

const money = (amount: number, currency: string) => `${currency} ${amount.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const rate = (value: number) => value.toLocaleString("en-GB", { maximumFractionDigits: 6 });

export function ConvertAssignmentCard({ row }: { row: ConvertAssignmentPreviewRow }) {
  const different = row.currencyCode !== row.displayCurrency;
  return <li className="cc-card">
    <div className="cc-card-head">
      <CreatorAvatarImage avatarUrl={row.avatarUrl} profileUrl={row.profileUrl} alt={row.name} sizeClassName="size-12" className="border-0" />
      <div className="min-w-0">
        <div className="font-semibold">{row.name}</div>
        <div className="text-xs text-muted-foreground">{row.handle ? `@${row.handle.replace(/^@/, "")} · ` : ""}{row.kind === "package" ? "Package" : "Creator"} · {row.deliverableCount} deliverables</div>
        {row.serviceDescription ? <p className="mt-1 text-xs text-muted-foreground">{row.serviceDescription}</p> : null}
      </div>
    </div>
    <div className="mt-3 space-y-3 text-sm sm:mt-0">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="text-xs text-muted-foreground">Client cost before agency fees</p>
          <p className="whitespace-nowrap font-semibold tabular-nums text-primary">{money(row.revenueDisplay, row.displayCurrency)}</p>
          {different ? <><p className="text-xs tabular-nums text-muted-foreground">≈ {money(row.revenue, row.currencyCode)}</p><p className="text-xs text-muted-foreground">{row.revenueRateSource} · 1 {row.currencyCode} = {rate(row.revenueRate)} {row.displayCurrency}</p></> : null}
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Creator / vendor cost</p>
          <p className="whitespace-nowrap font-semibold tabular-nums">{money(row.cost, row.currencyCode)}</p>
          {different ? <><p className="text-xs tabular-nums text-muted-foreground">≈ {money(row.costDisplay, row.displayCurrency)}</p><p className="text-xs text-muted-foreground">{row.costRateSource} · 1 {row.currencyCode} = {rate(row.costRate)} {row.displayCurrency}</p></> : null}
        </div>
      </div>
      <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-2 text-xs tabular-nums">
        <span className="text-muted-foreground">Agency fees ({row.afPct}%) · {money(row.agencyFeesDisplay, row.displayCurrency)}</span>
        <strong>Client total incl. fees · {money(row.totalDisplay, row.displayCurrency)}</strong>
      </div>
    </div>
  </li>;
}
