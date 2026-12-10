import { readFreeClientPrice, toggleFreeClientPrice, type FreeClientPrice } from "@/lib/commercial/free-client-price";

import { QuotationDecimalInput } from "@/features/quotations/components/quotation-decimal-input";
import { useUndoableState } from "@/lib/productivity/workspace-undo";
import { formatDocumentNumberForDisplay } from "@/lib/documents/format-document-number";

import "@/app/commercial-workspace.css";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Loader2Icon, Table2Icon } from "lucide-react";
import { toast } from "sonner";

import { CreatorAvatarImage } from "@/components/creator/creator-avatar-image";
import { UnsavedChangesBar } from "@/components/forms/unsaved-changes-bar";
import { useConfirmAction } from "@/components/shared/confirm-action-provider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { updateAssignmentLineCommercialsAction } from "@/features/campaigns/actions/update-assignment-line-commercials";
import {
  CommercialRevisionDialog,
  type CommercialRevisionDialogLine,
} from "@/features/campaigns/components/commercial-revision-dialog";
import { useRefreshCampaignAfterOperationalMutation } from "@/features/campaigns/hooks/campaign-operational-refresh";
import type { CampaignLineWorkspace } from "@/features/campaigns/types";
import type { AssignmentHierarchy } from "@/features/campaigns/types/assignment-hierarchy";
import { commercialWorkspaceLineTotals as lineGp, commercialWorkspaceTotals as sumDrafts } from "@/lib/assignments/commercial-workspace-totals";
import { resolveAssignmentCreatorIdentity } from "@/lib/campaigns/resolve-assignment-creator-label";
import { commercialWorkspaceCreatorCardClass } from "@/lib/quotations/commercial-workspace/creator-card-class";
import {
  profitabilityBandLabel,
  resolveProfitabilityBand,
} from "@/lib/quotations/commercial-workspace/profitability-thresholds";
import { cn } from "@/lib/utils";

const CS = {
  dark: "#0d1220",
  gray: "#6b7280",
  muted: "#9aa3b5",
  line: "#e3e8f2",
  green: "#1D9E75",
  warn: "#EA580C",
  critical: "#DC2626",
} as const;

type CommercialDraft = FreeClientPrice & {
  lineId: string;
  revenue_before_vat: number;
  cost_before_vat: number;
  usage_rights_amount: number;
  usage_rights_cost: number;
  agency_fee_percent: number;
};

type AssignmentCommercialWorkspaceDialogProps = {
  campaignId: string;
  currencyCode: string;
  hierarchy: AssignmentHierarchy;
  canManage?: boolean;
  className?: string;
};

type HealthFilter = "all" | "healthy" | "warning" | "critical";

function money(n: number): string {
  return new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    Number.isFinite(n) ? n : 0
  );
}

function fmtStat(amount: number, currency: string): string {
  return `${money(amount)} ${currency}`;
}

function draftFromLine(line: CampaignLineWorkspace): CommercialDraft {
  return {
    lineId: line.id,
    ...readFreeClientPrice(line),
    revenue_before_vat: Number(line.revenue_before_vat ?? line.revenue ?? 0),
    cost_before_vat: Number(line.cost_before_vat ?? line.cost ?? 0),
    usage_rights_amount: Number(line.usage_rights_amount ?? 0),
    usage_rights_cost: Number(line.usage_rights_cost ?? 0),
    agency_fee_percent: Number(line.agency_fee_percent ?? 0),
  };
}

function draftsEqual(a: CommercialDraft, b: CommercialDraft): boolean {
  return (
    a.free_for_client === b.free_for_client &&
    JSON.stringify(a.client_price_before_free) === JSON.stringify(b.client_price_before_free) &&
    a.revenue_before_vat === b.revenue_before_vat &&
    a.cost_before_vat === b.cost_before_vat &&
    a.usage_rights_amount === b.usage_rights_amount &&
    a.usage_rights_cost === b.usage_rights_cost &&
    a.agency_fee_percent === b.agency_fee_percent
  );
}

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "green" | "warn" | "critical";
}) {
  return (
    <div className="discovery-search-exact-stat-box">
      <p className="discovery-search-exact-stat-col-label uppercase tracking-[0.03em]">
        {label}
      </p>
      <p
        className="discovery-search-exact-stat-value mt-1"
        style={{
          color:
            tone === "green"
              ? CS.green
              : tone === "warn"
                ? CS.warn
                : tone === "critical"
                  ? CS.critical
                  : CS.dark,
        }}
      >
        {value}
      </p>
    </div>
  );
}

function CommercialTotals({ totals, currency }: { totals: ReturnType<typeof sumDrafts>; currency: string }) {
  const tone = totals.gp < 0 ? "critical" : "green";
  return <div className="cw-stat-grid">
    <StatCard label="Base client price" value={fmtStat(totals.revenue, currency)} />
    <StatCard label="Usage rights · client" value={fmtStat(totals.ur, currency)} />
    <StatCard label="Agency fee amount" value={fmtStat(totals.af, currency)} />
    <StatCard label="Client total · ex VAT" value={fmtStat(totals.billable, currency)} />
    <StatCard label="Total cost · incl. rights" value={fmtStat(totals.cost, currency)} />
    <StatCard label="Gross profit" value={fmtStat(totals.gp, currency)} tone={tone} />
    <StatCard label="Margin · GP / client total" value={totals.gpPct.toFixed(1) + "%"} tone={tone} />
    <StatCard label="Markup · GP / total cost" value={totals.markupPct == null ? "—" : totals.markupPct.toFixed(1) + "%"} tone={tone} />
  </div>;
}

/**
 * Quotation-style Commercial Workspace for Assignments.
 * Edits creator-line commercial masters and saves through updateCampaignLine.
 */
export function AssignmentCommercialWorkspaceDialog({
  campaignId,
  currencyCode,
  hierarchy,
  canManage = true,
  className,
}: AssignmentCommercialWorkspaceDialogProps) {
  const refreshAfterOperationalMutation = useRefreshCampaignAfterOperationalMutation();
  const { confirm } = useConfirmAction();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [drafts, setDrafts, resetDrafts] = useUndoableState<Record<string, CommercialDraft>>({}, "Campaign pricing", open && canManage && !pending);
  const [search, setSearch] = useState("");
  const [healthFilter, setHealthFilter] = useState<HealthFilter>("all");
  const [revisionOpen, setRevisionOpen] = useState(false);
  const [revisionQuotationId, setRevisionQuotationId] = useState<string | null>(
    null
  );
  const [revisionLines, setRevisionLines] = useState<CommercialRevisionDialogLine[]>(
    []
  );

  const lines = useMemo(
    () => hierarchy.groups.map((group) => group.line),
    [hierarchy.groups]
  );

  const baseline = useMemo(() => {
    const map: Record<string, CommercialDraft> = {};
    for (const line of lines) map[line.id] = draftFromLine(line);
    return map;
  }, [lines]);

  useEffect(() => {
    if (!open) return;
    resetDrafts(baseline);
    setSelected(new Set(lines.map((line) => line.id)));
    setSearch("");
    setHealthFilter("all");
  }, [open, baseline, lines]);

  const dirtyLines = useMemo(() => {
    return lines.filter((line) => {
      const draft = drafts[line.id];
      const base = baseline[line.id];
      if (!draft || !base) return false;
      return !draftsEqual(draft, base);
    });
  }, [lines, drafts, baseline]);

  const enriched = useMemo(() => {
    return lines.map((line) => {
      const draft = drafts[line.id] ?? baseline[line.id]!;
      const { af, billable, cost, gp, gpPct, markupPct } = lineGp(draft);
      const band = resolveProfitabilityBand(gpPct);
      return { line, draft, af, billable, cost, gp, gpPct, markupPct, band };
    });
  }, [lines, drafts, baseline]);

  const health = useMemo(() => {
    let healthy = 0;
    let warning = 0;
    let critical = 0;
    for (const row of enriched) {
      if (row.band === "healthy") healthy += 1;
      else if (row.band === "warning") warning += 1;
      else critical += 1;
    }
    return { healthy, warning, critical };
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((row) => {
      if (healthFilter !== "all" && row.band !== healthFilter) return false;
      if (!q) return true;
      const identity = resolveAssignmentCreatorIdentity(row.line);
      const hay =
        `${identity.name} ${identity.handle ?? ""} ${row.line.document_number}`.toLowerCase();
      return hay.includes(q);
    });
  }, [enriched, search, healthFilter]);

  const selectionTotals = useMemo(() => {
    const selectedDrafts = enriched
      .filter((row) => selected.has(row.line.id))
      .map((row) => row.draft);
    return sumDrafts(selectedDrafts);
  }, [enriched, selected]);

  const assignmentTotals = useMemo(
    () => sumDrafts(enriched.map((row) => row.draft)),
    [enriched]
  );

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((row) => selected.has(row.line.id));

  function patchDraft(lineId: string, patch: Partial<CommercialDraft>) {
    const line = lines.find((entry) => entry.id === lineId);
    patch = { ...patch };
    if (line?.commercial_client_locked ?? line?.revenue_locked) {
      delete patch.revenue_before_vat;
      delete patch.usage_rights_amount;
      delete patch.agency_fee_percent;
    }
    if (line?.commercial_cost_locked ?? line?.cost_locked) {
      delete patch.cost_before_vat;
      delete patch.usage_rights_cost;
    }
    setDrafts((prev) => {
      const current = prev[lineId] ?? baseline[lineId];
      if (!current) return prev;
      return { ...prev, [lineId]: { ...current, ...patch, lineId } };
    });
  }

  function handleDiscard() {
    resetDrafts(baseline);
  }

  function handleSave() {
    if (!canManage || dirtyLines.length === 0) return;
    startTransition(async () => {
      try {
        const result = await updateAssignmentLineCommercialsAction({
          campaignId,
          lines: dirtyLines.map((line) => {
            const draft = drafts[line.id]!;
            return {
              lineId: line.id,
              free_for_client: draft.free_for_client,
              client_price_before_free: draft.client_price_before_free,
              revenue_before_vat: draft.revenue_before_vat,
              cost_before_vat: draft.cost_before_vat,
              usage_rights_amount: draft.usage_rights_amount,
              usage_rights_cost: draft.usage_rights_cost,
              agency_fee_percent: draft.agency_fee_percent,
            };
          }),
        });
        if (!result.ok) {
          if (
            result.code === "FINANCE_LOCKED" &&
            result.revisionLines &&
            result.revisionLines.length > 0 &&
            result.quotationId
          ) {
            const accepted = await confirm({
              title: result.confirmationTitle ?? "Commercial Revision required",
              description:
                result.confirmationDescription ?? result.message,
              confirmLabel: result.confirmLabel ?? "Create Commercial Revision",
            });
            if (!accepted) return;
            setRevisionQuotationId(result.quotationId);
            setRevisionLines(result.revisionLines);
            setRevisionOpen(true);
            return;
          }

          if (
            result.code === "FINANCE_LOCKED" &&
            (!result.revisionLines?.length || !result.quotationId)
          ) {
            toast.error(
              "Cannot start Commercial Revision — missing Quotation / Commercial Line linkage."
            );
            return;
          }

          const isFinanceOrSync =
            result.code === "FINANCE_LOCKED" ||
            result.code === "COMMERCIAL_SYNC_CONFIRMATION_REQUIRED" ||
            result.code === "DUPLICATE_IN_FLIGHT";
          toast.error(result.message, {
            duration: isFinanceOrSync ? 10_000 : 6_000,
          });
          return;
        }
        const needsIoFollowUp =
          result.message.toLowerCase().includes("revision required") ||
          result.message.toLowerCase().includes("re-approval");
        if (needsIoFollowUp) {
          toast.success(result.message, { duration: 10_000 });
        } else {
          toast.success(result.message);
        }
        refreshAfterOperationalMutation();
        setOpen(false);
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "Failed to save assignment commercials."
        );
      }
    });
  }

  const currency = (currencyCode || hierarchy.currency_code || "EGP").toUpperCase();
  return (
    <>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          data-action-tone="finance" variant="outline"
          className={cn("thinkway-campaign-btn h-[27px] gap-1.5 px-2.5 text-[11.5px]", className)}
          disabled={lines.length === 0}
        >
          <Table2Icon className="size-3.5" />
          Commercial Workspace
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton
        className="commercial-workspace-dialog assignment-commercial-dialog flex h-[min(92vh,820px)] max-h-[min(92vh,820px)] min-h-0 w-[min(98vw,1280px)] max-w-[min(98vw,1280px)] flex-col gap-0 overflow-hidden rounded-xl border-[0.5px] p-0 sm:max-w-[min(98vw,1280px)]"
        style={{ borderColor: CS.line, backgroundColor: "#fff", color: CS.dark }}
      >
        <div
          className="shrink-0 px-5 py-3"
          style={{ borderBottom: `0.5px solid ${CS.line}` }}
        >
          <DialogTitle className="m-0 text-base font-semibold" style={{ color: CS.dark }}>
            Commercial Workspace
          </DialogTitle>
          <p className="m-0 mt-0.5 text-xs" style={{ color: CS.gray }}>
            {lines.length} creator lines · all amounts exclude VAT · {currency}
            {!canManage ? " · read-only" : null}
          </p>
        </div>

        <div
          className="cw-summary-scroll shrink-0 space-y-3 px-5 py-3"
          style={{ borderBottom: `0.5px solid ${CS.line}`, background: "#fff", maxHeight: "42vh", overflowY: "auto" }}
        >
          <div className="grid gap-3">
            <div className="cgroup quotation-creator-card">
              <div className="cw-kpi-inner">
                <p className="cw-kpi-title">Selection · {selected.size}</p>
                <CommercialTotals totals={selectionTotals} currency={currency} />
              </div>
            </div>
            <div className="cgroup quotation-creator-card">
              <div className="cw-kpi-inner">
                <p className="cw-kpi-title">Assignments · {lines.length}</p>
                <CommercialTotals totals={assignmentTotals} currency={currency} />
              </div>
            </div>
            <div className="cgroup quotation-creator-card min-w-[148px]">
              <div className="cw-kpi-inner">
                <p className="cw-kpi-title">Commercial Health</p>
                <div className="cw-health-stack" style={{ flexDirection: "row", flexWrap: "wrap" }}>
                  {(
                    [
                      ["healthy", "Healthy", health.healthy, "quotation-creator-card--green"],
                      ["warning", "Warning", health.warning, "quotation-creator-card--orange"],
                      [
                        "critical",
                        "Critical",
                        health.critical,
                        "quotation-creator-card--missing-cost",
                      ],
                    ] as const
                  ).map(([filter, label, count, cardClass]) => (
                    <button
                      key={filter}
                      style={{ flex: 1, minWidth: 120 }}
                      type="button"
                      onClick={() =>
                        setHealthFilter((prev) => (prev === filter ? "all" : filter))
                      }
                      className={cn(
                        "cgroup quotation-creator-card flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold",
                        cardClass,
                        healthFilter === filter && "ring-2 ring-[#0057FF]/30"
                      )}
                    >
                      <span>{label}</span>
                      <span className="tabular-nums">{count}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter influencers…"
              className="h-8 w-[180px] text-xs"
            />
            <span className="text-[11px] text-muted-foreground">
              {dirtyLines.length} unsaved · {filtered.length} shown
            </span>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-5 pb-2">
          <div
            className="mb-2 flex shrink-0 items-center gap-3 py-1"
            style={{ borderBottom: `0.5px solid ${CS.line}` }}
          >
            <Checkbox
              checked={allFilteredSelected}
              onCheckedChange={() => {
                setSelected((prev) => {
                  const next = new Set(prev);
                  if (allFilteredSelected) {
                    filtered.forEach((row) => next.delete(row.line.id));
                  } else {
                    filtered.forEach((row) => next.add(row.line.id));
                  }
                  return next;
                });
              }}
              aria-label="Select filtered"
            />
            <span
              className="text-[11px] font-semibold uppercase tracking-wide"
              style={{ color: CS.muted }}
            >
              Creators · {filtered.length}
            </span>
          </div>

          <div className="cw-card-list min-h-0 flex-1 overflow-auto">
            {filtered.length === 0 ? (
              <div className="cgroup quotation-creator-card">
                <div
                  className="cw-kpi-inner py-10 text-center text-sm"
                  style={{ color: CS.muted }}
                >
                  No lines match this filter.
                </div>
              </div>
            ) : (
              filtered.map(({ line, draft, af, billable, cost, gp, gpPct, markupPct, band }) => {
                const identity = resolveAssignmentCreatorIdentity(line);
                const clientLocked = line.commercial_client_locked ?? line.revenue_locked;
                const costLocked = line.commercial_cost_locked ?? line.cost_locked;
                const locked = clientLocked || costLocked;
                const isSelected = selected.has(line.id);
                const avatarUrl =
                  line.creator_avatar_url ??
                  line.influencer_avatar_url ??
                  line.creator_profile_image_url;

                return (
                  <div
                    key={line.id}
                    className={cn(
                      "cgroup quotation-creator-card",
                      commercialWorkspaceCreatorCardClass(band),
                      !isSelected && "cw-card-row--dimmed"
                    )}
                  >
                    <div className="cw-card-row" style={{ display: "grid", gridTemplateColumns: "18px 64px minmax(0, 1fr)", gap: 12 }}>
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => {
                          setSelected((prev) => {
                            const next = new Set(prev);
                            if (next.has(line.id)) next.delete(line.id);
                            else next.add(line.id);
                            return next;
                          });
                        }}
                        aria-label={`Select ${identity.name}`}
                      />

                      <div
                        className="cw-avatar-wrap relative shrink-0 overflow-hidden rounded-full"
                        style={{ width: 64, height: 64 }}
                      >
                        <CreatorAvatarImage
                          avatarUrl={avatarUrl}
                          profileUrl={null}
                          alt={identity.name}
                          sizeClassName="!size-full"
                          className="!size-full border-0 bg-[var(--surface,#f3f6fc)] [&_img]:!size-full [&_img]:object-cover [&_img]:object-center"
                        />
                      </div>

                      <div className="cg-id min-w-[140px] max-w-[220px] shrink-0 self-center">
                        <div className="cg-name">
                          <span className="truncate font-bold text-[var(--text,#0d1220)]">
                            {identity.name}
                          </span>
                        </div>
                        <div className="cg-handle truncate">
                          {identity.handle ? `@${identity.handle} · ` : ""}
                          {formatDocumentNumberForDisplay(line.document_number)}
                          {line.assignment?.pricing_mode === "per_deliverable"
                            ? " · Per deliverable"
                            : " · Package"}
                          {locked ? " · Locked" : ""}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span className="shortlist-creator-status-pill inline-flex h-[21px] items-center rounded-full bg-[#f1f4fa] px-2.5 text-[10.5px] font-bold text-[#727d92]">
                            {profitabilityBandLabel(band)}
                          </span>
                        </div>
                      </div>

                      <div className="cw-card-fields" style={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(115px, 1fr))", gap: 12 }}>
                        <div className="cw-field">
                          <span className="cw-field-label">Creator cost</span>
                          <QuotationDecimalInput
                            style={{ width: "100%", minWidth: 0 }}
                            className="h-8 w-[120px] text-right text-xs tabular-nums"
                            value={draft.cost_before_vat}
                            disabled={!canManage || costLocked || pending}
                            isValid={value => value >= 0}
                            onCommit={value => patchDraft(line.id, { cost_before_vat: value })}
                          />
                        </div>
                        <div className="cw-field">
                          <span className="cw-field-label">Base client price</span>
                          <QuotationDecimalInput
                            style={{ width: "100%", minWidth: 0 }}
                            className="h-8 w-[120px] text-right text-xs tabular-nums"
                            value={draft.revenue_before_vat}
                            disabled={!canManage || clientLocked || pending || draft.free_for_client}
                            isValid={value => value >= 0}
                            onCommit={value => patchDraft(line.id, { revenue_before_vat: value })}
                          />
                        </div>
                        <div className="cw-field">
                          <span className="cw-field-label">Agency fee %</span>
                          <QuotationDecimalInput
                            style={{ width: "100%", minWidth: 0 }}
                            className="h-8 w-[72px] text-right text-xs"
                            value={draft.agency_fee_percent}
                            disabled={!canManage || clientLocked || pending || draft.free_for_client}
                            isValid={value => value >= 0 && value <= 100}
                            onCommit={value => patchDraft(line.id, { agency_fee_percent: value })}
                          />
                        </div>
                        <div className="cw-field">
                          <span className="cw-field-label">Usage rights · client</span>
                          <QuotationDecimalInput
                            style={{ width: "100%", minWidth: 0 }}
                            className="h-8 w-[100px] text-right text-xs tabular-nums"
                            value={draft.usage_rights_amount}
                            disabled={!canManage || clientLocked || pending || draft.free_for_client}
                            isValid={value => value >= 0}
                            onCommit={value => patchDraft(line.id, { usage_rights_amount: value })}
                          />
                        </div>
                        <div className="cw-field">
                          <span className="cw-field-label">Usage rights · cost</span>
                          <QuotationDecimalInput
                            style={{ width: "100%", minWidth: 0 }}
                            className="h-8 w-[100px] text-right text-xs tabular-nums"
                            value={draft.usage_rights_cost}
                            disabled={!canManage || costLocked || pending}
                            isValid={value => value >= 0}
                            onCommit={value => patchDraft(line.id, { usage_rights_cost: value })}
                          />
                        </div>
                      </div>
                      <div className="cw-line-totals" style={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, paddingTop: 12, borderTop: `1px solid ${CS.line}` }}>
                        {[
                          ["Agency fee amount", fmtStat(af, currency)],
                          ["Client total · ex VAT", fmtStat(billable, currency)],
                          ["Total cost · incl. rights", fmtStat(cost, currency)],
                          ["Gross profit", fmtStat(gp, currency)],
                          ["Margin · GP / client total", gpPct.toFixed(1) + "%"],
                          ["Markup · GP / total cost", markupPct == null ? "—" : markupPct.toFixed(1) + "%"],
                        ].map(([label, value], index) => <div className="cw-field" key={label}>
                          <span className="cw-field-label">{label}</span>
                          <span className="cw-field-value" style={{ overflowWrap: "anywhere", color: index < 3 ? CS.dark : gp < 0 ? CS.critical : CS.green }}>{value}</span>
                        </div>)}
                      </div>
                          <label className="cw-free-client" style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 8, padding: "4px 0" }}><input type="checkbox" checked={draft.free_for_client} disabled={!canManage || clientLocked || pending} onChange={event => { const next = toggleFreeClientPrice(draft, draft.revenue_before_vat, draft.usage_rights_amount, event.target.checked); patchDraft(line.id, { free_for_client: next.free_for_client, client_price_before_free: next.client_price_before_free, revenue_before_vat: next.revenue, usage_rights_amount: next.usage }); }} />Free for the client</label>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {canManage ? (
          <div
            className="shrink-0 px-5 pb-3 pt-1"
            style={{ borderTop: `0.5px solid ${CS.line}` }}
          >
            <UnsavedChangesBar
              isDirty={dirtyLines.length > 0}
              isSaving={pending}
              onSave={handleSave}
              onCancel={() => setOpen(false)}
              onReset={handleDiscard}
              cancelLabel="Close"
              resetLabel="Discard"
              saveLabel={
                dirtyLines.length > 0
                  ? `Save (${dirtyLines.length})`
                  : "Save"
              }
              enableLeaveGuard={false}
              status={
                pending ? (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Loader2Icon className="size-3 animate-spin" /> Saving assignment
                    commercials…
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Changes apply to creator lines in Assignments
                  </span>
                )
              }
            />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
    {revisionQuotationId ? (
      <CommercialRevisionDialog
        open={revisionOpen}
        onOpenChange={setRevisionOpen}
        campaignHeaderId={campaignId}
        quotationId={revisionQuotationId}
        lines={revisionLines}
        onSubmitted={() => {
          resetDrafts(baseline);
          refreshAfterOperationalMutation();
          setOpen(false);
        }}
      />
    ) : null}
    </>
  );
}
