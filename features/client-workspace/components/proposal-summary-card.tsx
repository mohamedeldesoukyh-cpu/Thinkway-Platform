"use client";

import { useId, useState, useTransition } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useRouter } from "next/navigation";

import { formatMoneyKpi } from "@/lib/finance/currency-format";

import {
  confirmCreatorsAction,
  decideReviewAction,
} from "../actions/client-workspace-actions";
import type { ClientCreatorSelectionState } from "../constants";
import { formatCompactCount, formatEngagementPct, TO_BE_CONFIRMED } from "../format";
import { projectSelectionSummaryFromCards } from "../media-plan-summary";
import { buildClientReviewPath, clientWorkspacePathReviewId } from "../journey-state";
import {
  APPROVE_SELECTED_CREATORS_LABEL,
  CONFIRM_CREATORS_SUPPORTING_TEXT,
  CONTINUE_TO_YOUR_SELECTION_LABEL,
  UNPRICED_INCLUDED_MESSAGE,
  buildCreatorApprovalConfirmation,
  canEnableApproveSelectedCreators,
  hydrateClientSelection,
  primaryActionForJourney,
  selectionCalculator,
  shortlistContinueToYourSelection,
} from "../selection-flow";
import type { ClientWorkspaceView } from "../types";
import { postCreatorApprovalSection } from "../visible-sections";
import { clientShowsCostAndFees } from "../quotation-client-facing";
import { useClientWorkspaceState } from "./client-workspace-state";
import { WorkspaceMoney } from "./workspace-money";
import { IconCheck } from "./review-icons";

function money(value: number | undefined, currency: string): string {
  return value != null ? formatMoneyKpi(value, currency) : TO_BE_CONFIRMED;
}

function Row({
  label,
  value,
  hint,
  big,
  missing,
}: {
  label: string;
  value: string;
  hint?: string;
  big?: boolean;
  missing?: boolean;
}) {
  return (
    <div className={big ? "sumrow big" : "sumrow"}>
      <span className="k">
        {label}
        {hint ? <span className="hint">{hint}</span> : null}
      </span>
      <span className={missing ? "v tbc" : "v"}><WorkspaceMoney value={value} /></span>
    </div>
  );
}

function Metric({
  label,
  value,
  missing,
}: {
  label: string;
  value: string;
  missing?: boolean;
}) {
  return (
    <div className="sumbar-m">
      <span className="l">{label}</span>
      <span className={missing ? "v tbc" : "v"}><WorkspaceMoney value={value} /></span>
    </div>
  );
}

export function ProposalSummaryCard({
  view,
  token,
  selection,
  variant = "card",
  showBulkControls = false,
  showActions = true,
  barAction = "none",
  onSelectAll,
  onClear,
}: {
  view: ClientWorkspaceView;
  token: string;
  selection?: Record<string, ClientCreatorSelectionState>;
  variant?: "card" | "bar";
  showBulkControls?: boolean;
  showActions?: boolean;
  barAction?: "continue" | "approve" | "none";
  onSelectAll?: () => void;
  onClear?: () => void;
}) {
  const router = useRouter();
  const { goToSection, optionsSaving } = useClientWorkspaceState();
  const [transitionPending, startTransition] = useTransition();
  const pending = transitionPending || optionsSaving;
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsId = useId();
  const pendingIds = view.journey?.pendingCommercialApprovalCreatorIds ?? [];
  const lockedIds = (view.journey?.clientApprovedCreatorIds ?? []).filter(
    (id) => !pendingIds.includes(id)
  );
  const resolvedSelection = hydrateClientSelection(
    view.creators,
    selection ??
      Object.fromEntries(view.creators.map((creator) => [creator.creatorId, creator.selection])),
    lockedIds
  );
  const calc = selectionCalculator(view.creators, resolvedSelection);
  const strategicOnly = view.review.source === "studio" || Boolean(view.entitlement?.hiddenTabs?.includes("commercial"));
  const currency = view.commercial.currency;
  const showCostAndFees = clientShowsCostAndFees(Boolean(view.hideCostAndFees));
  const clientCost = calc.pricedInvestment;
  const agencyFees = calc.agencyFees;
  const totalInvestment = calc.totalInvestment;
  const hasPricedTotals = calc.pricedSelectedCount > 0;
  const confirmation = buildCreatorApprovalConfirmation(view.creators, resolvedSelection);
  const forecast = projectSelectionSummaryFromCards(view.creators, resolvedSelection, currency);
  const er =
    forecast.averageEngagementRate != null
      ? formatEngagementPct(forecast.averageEngagementRate)
      : TO_BE_CONFIRMED;
  const pathReviewId = clientWorkspacePathReviewId({
    historical: Boolean(view.journey?.historical),
    viewedReviewId: view.review.id,
    canonicalReviewId: view.journey?.canonicalReviewId,
  });
  const creatorsHref = buildClientReviewPath(pathReviewId, token, "creators");
  const confirmed = Boolean(view.journey?.selectionConfirmed);
  const primary = primaryActionForJourney({
    canConfirmCreators: Boolean(view.journey?.canConfirmCreators),
    canApproveFinalQuotation: Boolean(view.journey?.canApproveFinalQuotation),
  });
  const pendingSelectedCount = pendingIds.filter((id) => resolvedSelection[id] === "accepted").length;
  const canApproveSelected = canEnableApproveSelectedCreators({
    historical: Boolean(view.journey?.historical),
    interactive: view.canDecide,
    selectedCount: calc.selectedCount,
    unpricedSelectedCount: calc.unpricedSelectedCount,
    selectionConfirmed: confirmed,
    pendingSelectedCount,
  });
  const showApproveSelected = barAction === "approve" && (!confirmed || pendingIds.length > 0);
  const showContinueToSelection = barAction === "continue" && !confirmed;
  const canContinueToSelection =
    showContinueToSelection && view.canDecide && !pending && calc.selectedCount > 0;
  const canAct =
    variant === "bar"
      ? view.canDecide && !pending && canApproveSelected
      : view.canDecide &&
        !pending &&
        (primary.kind === "approve" ? calc.pricedSelectedCount > 0 : canApproveSelected);
  const actionLabel =
    variant === "bar"
      ? showApproveSelected
        ? APPROVE_SELECTED_CREATORS_LABEL
        : null
      : primary.label || null;
  const emptyHint =
    calc.selectedCount === 0 && view.canDecide && !confirmed
      ? "Select creators to build your campaign quotation."
      : strategicOnly ? null : calc.unpricedMessage;

  function openSection(
    event: React.MouseEvent<HTMLAnchorElement>,
    next: "creators" | "commercial"
  ) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    goToSection(next);
  }

  function runConfirmCreators() {
    if (pending) return;
    startTransition(async () => {
      const result = await confirmCreatorsAction({ token });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setConfirmOpen(false);
      goToSection(postCreatorApprovalSection(view));
      router.refresh();
    });
  }

  function runPrimary() {
    if (pending) return;
    if (variant === "bar" || primary.kind === "confirm") {
      setError(null);
      setConfirmOpen(true);
      return;
    }
    startTransition(async () => {
      const result = await decideReviewAction({
        token,
        decision: "approved",
        stage: "quotation",
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.refresh();
    });
  }

  if (variant === "bar") {
    return (
      <>
      <div className="summary sumbar">
        <Metric label="Selected" value={`${calc.selectedCount} of ${view.creators.length}`} />
        {!strategicOnly && showCostAndFees ? (
          <>
        <Metric
          label="Before fees"
          value={hasPricedTotals ? formatMoneyKpi(clientCost, currency) : TO_BE_CONFIRMED}
          missing={!hasPricedTotals}
        />
        <Metric
          label="Agency Fees"
          value={hasPricedTotals ? formatMoneyKpi(agencyFees, currency) : TO_BE_CONFIRMED}
          missing={!hasPricedTotals}
        />
          </>
        ) : null}
        {!strategicOnly ? <Metric
          label="Total Investment"
          value={hasPricedTotals ? formatMoneyKpi(totalInvestment, currency) : TO_BE_CONFIRMED}
          missing={!hasPricedTotals}
        /> : null}
        <div className="sp" />
        <div className="sumbar-cta">
            {optionsSaving ? <span className="cw-save-status" role="status">Saving selection…</span> : null}
            <button type="button" className="btn ghost cw-summary-toggle" aria-expanded={detailsOpen} aria-controls={detailsId} onClick={() => setDetailsOpen(open => !open)}>Details</button>
            {confirmed ? (
              <span className="sc ok">Client Approved</span>
            ) : showContinueToSelection ? (
              <button
                type="button"
                className="btn pri"
                disabled={!canContinueToSelection}
                onClick={() => goToSection(shortlistContinueToYourSelection().section)}
              >
                Review selection
              </button>
            ) : showApproveSelected ? (
              <button type="button" className="btn pri" disabled={!canAct} onClick={runPrimary}>
                <IconCheck />
                {APPROVE_SELECTED_CREATORS_LABEL}
              </button>
            ) : null}
          </div>
        <div id={detailsId} className="cw-summary-details" hidden={!detailsOpen}>
        {!strategicOnly ? <Metric label="Priced" value={String(calc.pricedSelectedCount)} /> : null}
        {!strategicOnly ? <Metric
          label="Pricing required"
          value={String(calc.unpricedSelectedCount)}
          missing={calc.unpricedSelectedCount > 0}
        /> : null}
            {showBulkControls ? (
              <>
                <button
                  type="button"
                  className="btn sec"
                  disabled={pending || confirmed || !view.canDecide}
                  onClick={onSelectAll}
                >
                  Select all
                </button>
                <button
                  type="button"
                  className="btn sec"
                  disabled={pending || confirmed || !view.canDecide}
                  onClick={onClear}
                >
                  Clear
                </button>
              </>
            ) : null}

{emptyHint ? <p className="sumbar-msg">{emptyHint}</p> : null}
</div>
{error ? <p className="sumbar-msg" role="alert">{error}</p> : calc.unpricedSelectedCount > 0 && emptyHint ? <p className="sumbar-msg">{emptyHint}</p> : null}
      </div>
      {confirmOpen ? (
        <Dialog open={confirmOpen} onOpenChange={(open) => { if (!pending) setConfirmOpen(open); }}>
        <DialogContent className="tw-review twr cw-redesign creator-approval-dialog" overlayClassName="!z-[300]" showCloseButton={false}>
          <div className="card confirm-panel">
            <p className="ck">Confirm selection</p>
            <DialogTitle asChild><h2 id="approve-creators-title">{APPROVE_SELECTED_CREATORS_LABEL}</h2></DialogTitle>
            <DialogDescription asChild><p className="note">{CONFIRM_CREATORS_SUPPORTING_TEXT}</p></DialogDescription>
            {!strategicOnly && confirmation.priced.length > 0 ? (
              <>
                <p className="subh">Priced creators</p>
                {confirmation.priced.map((row) => (
                  <div className="sumrow" key={row.creatorId}>
                    <span className="k">
                      {row.displayName}
                      <span className="hint">{row.deliverables}</span>
                      {row.basePrice != null ? <span className="hint">Creator services {formatMoneyKpi(row.basePrice, currency)} · Agency fees {formatMoneyKpi(row.agencyFee ?? 0, currency)}{row.usageRights ? ` · Usage rights ${formatMoneyKpi(row.usageRights, currency)}` : ""}</span> : null}
                    </span>
                    <span className="v">{formatMoneyKpi(row.price ?? 0, currency)}</span>
                  </div>
                ))}
              </>
            ) : null}
            {!strategicOnly && confirmation.unpriced.length > 0 ? (
              <>
                <p className="subh">Pricing required</p>
                {confirmation.unpriced.map((row) => (
                  <div className="sumrow" key={row.creatorId}>
                    <span className="k">
                      {row.displayName}
                      <span className="hint">{row.deliverables}</span>
                    </span>
                    <span className="v tbc">{TO_BE_CONFIRMED}</span>
                  </div>
                ))}
              </>
            ) : null}
            <div className="sumrow">
              <span className="k">Selected creators</span>
              <span className="v">{confirmation.selectedCount}</span>
            </div>
            {!strategicOnly ? <div className="sumrow">
              <span className="k">Priced creators</span>
              <span className="v">{confirmation.pricedCount}</span>
            </div> : null}
            {!strategicOnly ? <div className="sumrow">
              <span className="k">Pricing required</span>
              <span className={confirmation.unpricedCount > 0 ? "v tbc" : "v"}>{confirmation.unpricedCount}</span>
            </div> : null}
            {!strategicOnly ? (
              <>
            <div className="sumrow">
              <span className="k">Cost</span>
              <span className={hasPricedTotals ? "v" : "v tbc"}>
                {hasPricedTotals ? formatMoneyKpi(confirmation.clientCost, currency) : TO_BE_CONFIRMED}
              </span>
            </div>
            <div className="sumrow">
              <span className="k">Agency Fees</span>
              <span className={hasPricedTotals ? "v" : "v tbc"}>
                {hasPricedTotals ? formatMoneyKpi(confirmation.agencyFees, currency) : TO_BE_CONFIRMED}
              </span>
            </div>
              </>
            ) : null}
            {!strategicOnly && confirmation.usageRights > 0 ? <div className="sumrow"><span className="k">Usage rights</span><span className="v">{formatMoneyKpi(confirmation.usageRights, currency)}</span></div> : null}
            {!strategicOnly ? <div className="sumrow big">
              <span className="k">Total Investment</span>
              <span className={hasPricedTotals ? "v" : "v tbc"}>
                {hasPricedTotals ? formatMoneyKpi(confirmation.totalInvestment, currency) : TO_BE_CONFIRMED}
              </span>
            </div> : null}
            {!strategicOnly ? <p className="note">{UNPRICED_INCLUDED_MESSAGE}</p> : null}
            <div className="dacts" style={{ justifyContent: "flex-start", marginTop: 16 }}>
              <button type="button" className="btn sec" disabled={pending} onClick={() => setConfirmOpen(false)}>
                Back / Review Selection
              </button>
              <button type="button" className="btn pri" disabled={pending} onClick={runConfirmCreators}>
                <IconCheck />
                {APPROVE_SELECTED_CREATORS_LABEL}
              </button>
            </div>
          </div>
        </DialogContent>
        </Dialog>
      ) : null}
      </>
    );
  }

  return (
    <div className="card sumcard">
      <p className="st">Proposal summary</p>
      <p className="ss">
        {view.overview.campaignName} · v{view.review.reviewNumber}
        {primary.kind === "confirm" ? ` · ${CONFIRM_CREATORS_SUPPORTING_TEXT}` : ""}
      </p>
      {!strategicOnly && showCostAndFees ? (
        <>
      {!strategicOnly ? <Row
        label="Cost"
        value={hasPricedTotals ? formatMoneyKpi(clientCost, currency) : TO_BE_CONFIRMED}
        missing={!hasPricedTotals}
        big
      /> : null}
      <Row
        label="Agency Fees"
        value={hasPricedTotals ? formatMoneyKpi(agencyFees, currency) : TO_BE_CONFIRMED}
        missing={!hasPricedTotals}
      />
        </>
      ) : null}
      <Row
        label="Total Investment"
        value={hasPricedTotals ? formatMoneyKpi(totalInvestment, currency) : TO_BE_CONFIRMED}
        missing={!hasPricedTotals}
      />
      <Row label="Creators selected" hint="based on selection" value={String(calc.selectedCount)} />
      {!strategicOnly ? <Row label="Priced" value={String(calc.pricedSelectedCount)} /> : null}
      {!strategicOnly ? <Row
        label="Pricing required"
        value={String(calc.unpricedSelectedCount)}
        missing={calc.unpricedSelectedCount > 0}
      /> : null}
      <Row
        label="Est. reach"
        hint="based on selection"
        value={formatCompactCount(forecast.estimatedReach)}
        missing={forecast.estimatedReach == null}
      />
      <Row
        label="Engagements"
        hint="based on selection"
        value={formatCompactCount(forecast.estimatedEngagements)}
        missing={forecast.estimatedEngagements == null}
      />
      <Row
        label="Engagement rate"
        hint="based on selection"
        value={er}
        missing={forecast.averageEngagementRate == null}
      />
      <Row
        label="CPE"
        hint="based on selection"
        value={money(forecast.cpe, currency)}
        missing={forecast.cpe == null}
      />
      <Row
        label="CPM"
        hint="based on selection"
        value={money(forecast.cpm, currency)}
        missing={forecast.cpm == null}
      />
      {error ? (
        <p className="ss" style={{ color: "var(--bad)", marginTop: 8 }}>
          {error}
        </p>
      ) : emptyHint ? (
        <p className="ss" style={{ marginTop: 8 }}>
          {emptyHint}
        </p>
      ) : null}
      {showActions && view.canDecide && actionLabel ? (
        <div className="cta sumcta">
          <button type="button" className="btn pri" disabled={!canAct} onClick={runPrimary}>
            <IconCheck />
            {actionLabel}
          </button>
          <a className="btn sec" href={creatorsHref} onClick={(event) => openSection(event, "creators")}>
            Edit selection
          </a>
        </div>
      ) : null}
    </div>
  );
}
