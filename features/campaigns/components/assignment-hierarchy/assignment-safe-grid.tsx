"use client";

import { AssignmentPostedRowBoundary } from "./assignment-grid-edit-session";
import { createPortal } from "react-dom";
import { AssignmentQuickActions } from "../assignment-quick-actions";
import { campaignMoney, useCampaignCurrency, CampaignLineFinancial } from "../campaign-money";
import { aggregateCampaignDisplayFinancials } from "@/lib/campaigns/campaign-display-financials";
import { creatorFxAmount } from "@/lib/commercial/creator-fx";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DocumentNumber } from "@/components/ui/document-number";
import { AssignmentCreatorCell } from "@/features/campaigns/components/assignment-hierarchy/assignment-creator-cell";
import { AssignmentFullDescriptionCell } from "@/features/campaigns/components/assignment-hierarchy/assignment-full-description-cell";
import { AssignmentPlatformPills } from "@/features/campaigns/components/assignment-hierarchy/assignment-platform-pills";
import { AssignmentExpandToggle } from "@/features/campaigns/components/assignment-hierarchy/assignment-expand-toggle";
import { AssignmentRowCircleControl } from "@/features/campaigns/components/assignment-hierarchy/assignment-row-circle-control";
import { RemoveAssignmentDialog } from "@/features/campaigns/components/remove-assignment-dialog";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { MoreHorizontalIcon } from "lucide-react";
import { createAssignmentDeliverableAction } from "@/features/campaigns/actions/assignment-deliverable-actions";
import { AssignmentsEmptyState } from "@/features/campaigns/components/assignments-empty-state";
import {
  FloatingSelectionBar,
  type AssignmentSelectionTotals,
} from "@/features/campaigns/components/assignment-hierarchy/floating-selection-bar";
import {
  AssignmentPricingCalculator,
  type AssignmentCalculatorLine,
} from "@/features/campaigns/components/assignment-hierarchy/assignment-pricing-calculator";
import { operationalFloatingBarContentClass } from "@/components/workspace/operational-floating-action-bar";
import { resolveSelectionActions } from "@/lib/billing/selection-action-engine";
import { AssignmentSafeDeliverableRows } from "@/features/campaigns/components/assignment-hierarchy/assignment-safe-deliverable-rows";
import {
  ASSIGNMENT_SAFE_GRID_COL_SPAN,
  SAFE_GRID_AMOUNT,
  SAFE_GRID_CHECKBOX,
  SAFE_GRID_CONTROL_CELL,
  SAFE_GRID_HIGHLIGHT_GP,
  SAFE_GRID_PARENT_ROW,
  SAFE_GRID_PARENT_ROW_EXPANDED,
  SAFE_GRID_SHELL,
  SAFE_GRID_TABLE,
  SAFE_GRID_TD,
  SAFE_GRID_TH,
  SAFE_GRID_HEAD,
} from "@/features/campaigns/components/assignment-hierarchy/assignment-safe-grid-styles";
import { AssignmentHighlightAmount } from "@/features/campaigns/components/assignment-hierarchy/assignment-highlight-amount";
import {
  AssignmentLineBillingBadge,
  AssignmentOpsStatusBadge,
} from "@/features/campaigns/components/assignment-hierarchy/assignment-status-badges";
import { ASSIGNMENT_GRID_MONEY_COL, ASSIGNMENT_GRID_VAT_COL } from "@/features/campaigns/components/assignment-hierarchy/assignment-grid-column-widths";
import {
  AssignmentGridCell,
  AssignmentGridRow,
} from "@/features/campaigns/components/assignment-hierarchy/assignment-grid-cell";
import { buildAssignmentCssGridCols } from "@/features/campaigns/components/assignment-hierarchy/assignment-css-grid";
import {
  fallbackChildTableWidthPx,
  getChildLeadingParentColumnIds,
  getFallbackLeadingWidths,
  getVisibleAssignmentGridColumns,
  sumVisibleParentColumnWidths,
} from "@/features/campaigns/components/assignment-hierarchy/assignment-grid-column-layout";
import { HIERARCHY_COLUMN_LABELS } from "@/features/campaigns/components/assignment-hierarchy/hierarchy-utils";
import { operationalZeroClass } from "@/features/campaigns/components/assignment-hierarchy/operational-amount";
import { OPERATIONAL_TABLE_FONT, operationalMarginAmountClass } from "@/features/campaigns/components/assignment-hierarchy/operational-table-typography";
import type {
  AssignmentHierarchy,
  AssignmentHierarchyGroup,
} from "@/features/campaigns/types/assignment-hierarchy";
import type { CampaignLineWorkspace } from "@/features/campaigns/types";
import {
  assignmentHierarchyBoundaryKey,
  logAssignmentHierarchyRows,
  logPreparedAssignmentRows,
  logRevisionHierarchyKeys,
  validateAssignmentHierarchyClient,
} from "@/lib/campaigns/assignment-row-debug";
import { useAssignmentAudienceView } from "@/features/campaigns/components/assignment-hierarchy/assignment-audience-view-context";
import { useAssignmentGridEditSession } from "@/features/campaigns/components/assignment-hierarchy/assignment-grid-edit-session";
import { resolveAssignmentsGridGates } from "@/lib/campaigns/assignments-grid-gates";
import {
  tryBuildAssignmentRowViewModel,
  type AssignmentRowViewModel,
} from "@/lib/campaigns/assignment-row-view-model";
import { logAssignmentsStage } from "@/lib/campaigns/assignments-render-log";
import { sanitizeAssignmentHierarchy } from "@/lib/campaigns/sanitize-assignment-hierarchy";
import {
  resolveAssignmentLineCurrency,
  resolveAssignmentLineCurrencyDisplay,
} from "@/lib/campaigns/assignment-line-currency";
import { formatPercent } from "@/features/campaigns/utils";
import { resolveAssignmentPrimaryHandle } from "@/lib/campaigns/assignment-detail-presenters";
import { cn } from "@/lib/utils";
import { useAssignmentCommercialPane } from "./assignment-commercial-pane";
import { computeClientBilling, assignmentClientBilling } from "@/lib/assignments/client-billing-commercial";
import type { OperationalSelectionPayload } from "@/lib/billing/operational-selection";
import {
  useOperationalChildColumnVisibleChecker,
  useOperationalColumnVisibleChecker,
  useOperationalVisibleColumnCount,
  useOperationalTableColumnsContext,
} from "@/components/tables/operational-table-column-context";
import {
  getCreatorConnectedPlatformOptions,
  getDeliverableTypeCodesForPlatform,
} from "@/lib/campaigns/deliverable-taxonomy";

type AssignmentSafeGridProps = {
  quickActionsContainer?: HTMLDivElement | null;
  campaignId: string;
  hierarchy: AssignmentHierarchy;
  campaignPoExceeded?: boolean;
  onEditLine: (line: CampaignLineWorkspace) => void;
  onOpenInfluencerDetail?: (
    group: AssignmentHierarchyGroup,
    row: AssignmentRowViewModel
  ) => void;
  onInvoiceLines?: (selection: OperationalSelectionPayload) => void;
  invoicePending?: boolean;
  onCreateAssignment?: () => void;
};

function tryRenderRowCells(
  lineId: string,
  colSpan: number,
  render: () => ReactNode
): ReactNode {
  try {
    if (process.env.NODE_ENV === "development") {
      console.log("[Assignments] RENDER ROW", lineId);
    }
    return render();
  } catch (error) {
    console.error("[Assignments] ROW CRASH", lineId, error);
    return (
      <div key={`fail-${lineId}`} className="bg-destructive/10 px-2 py-2 text-xs text-destructive">
        ROW FAILED {lineId}
      </div>
    );
  }
}

export function AssignmentSafeGrid({
  campaignId,
  hierarchy,
  quickActionsContainer,
  campaignPoExceeded = false,
  onEditLine,
  onOpenInfluencerDetail,
  onInvoiceLines,
  invoicePending = false,
  onCreateAssignment,
}: AssignmentSafeGridProps) {
  const [removingLine, setRemovingLine] = useState<CampaignLineWorkspace | null>(null);
  const openingAssignmentEditor = useRef(false);
  const commercialPane = useAssignmentCommercialPane();
  const audienceView = useAssignmentAudienceView();
  const gridEdit = useAssignmentGridEditSession();
  const router = useRouter();
  const [pendingAdd, startAddTransition] = useTransition();
  const gates = resolveAssignmentsGridGates(audienceView);
  const col = useOperationalColumnVisibleChecker();
  const childCol = useOperationalChildColumnVisibleChecker();
  const parentColSpan = useOperationalVisibleColumnCount();
  const { state: parentColumnState } = useOperationalTableColumnsContext();

  const visibleParentColumns = useMemo(
    () => getVisibleAssignmentGridColumns(col, gates).sort((a, b) => parentColumnState.order.indexOf(a) - parentColumnState.order.indexOf(b)),
    [col, gates, parentColumnState.order]
  );
  const gridCols = useMemo(
    () => buildAssignmentCssGridCols(visibleParentColumns),
    [visibleParentColumns]
  );

  const childGridAlignment = useMemo(
    () => ({
      leadingParentColumnIds: getChildLeadingParentColumnIds(col, gates),
      fallbackLeadingWidths: getFallbackLeadingWidths(col, gates),
      fallbackChildTableWidthPx: fallbackChildTableWidthPx(col, gates, childCol),
    }),
    [col, childCol, gates]
  );

  const parentTableMinWidthPx = useMemo(
    () => sumVisibleParentColumnWidths(col, gates),
    [col, gates]
  );

  logAssignmentsStage("safe grid render start", {
    campaignId,
    groups: hierarchy.groups?.length ?? 0,
  });

  const sanitized = useMemo(
    () => sanitizeAssignmentHierarchy(hierarchy, { campaignId }),
    [hierarchy, campaignId]
  );

  useEffect(() => {
    logAssignmentHierarchyRows(hierarchy, {
      campaignId,
      layer: "safe-grid",
    });
    validateAssignmentHierarchyClient(hierarchy);
  }, [hierarchy, campaignId]);

  const [selectedLineIds, setSelectedLineIds] = useState<Set<string>>(new Set());
  const [selectedDeliverableIds, setSelectedDeliverableIds] = useState<Set<string>>(
    new Set()
  );
  const [mobileDetailIds, setMobileDetailIds] = useState<Set<string>>(new Set());
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [calculatorOpen, setCalculatorOpen] = useState(false);

  const hierarchySignature = useMemo(
    () => assignmentHierarchyBoundaryKey(hierarchy),
    [hierarchy]
  );

  const resetOperationalUiState = useCallback(() => {
    setSelectedLineIds(new Set());
    setSelectedDeliverableIds(new Set());
    setExpandedIds(new Set());
  }, []);

  useEffect(() => {
    if (audienceView === "client") {
      resetOperationalUiState();
    }
  }, [audienceView, resetOperationalUiState]);

  const prevCampaignIdRef = useRef(campaignId);

  useEffect(() => {
    if (prevCampaignIdRef.current !== campaignId) {
      resetOperationalUiState();
      prevCampaignIdRef.current = campaignId;
    }
    logRevisionHierarchyKeys(hierarchy, { campaignId });
  }, [hierarchySignature, hierarchy, campaignId, resetOperationalUiState]);

  const preparedRows = useMemo(() => {
    const rows: AssignmentRowViewModel[] = [];
    for (const group of sanitized.groups) {
      const vm = tryBuildAssignmentRowViewModel(group, {
        campaignId,
        billingContext: sanitized.billing_context,
      });
      if (vm) rows.push(vm);
    }
    return rows;
  }, [sanitized, campaignId]);

  useEffect(() => {
    if (preparedRows.length > 0) {
      logPreparedAssignmentRows(preparedRows, {
        campaignId,
        layer: "safe-grid",
      });
    }
  }, [preparedRows, campaignId]);

  useEffect(() => {
    if (!gridEdit.isEditing) return;
    setExpandedIds(new Set(preparedRows.map((row) => row.lineId)));
  }, [gridEdit.isEditing, preparedRows]);

  const addChildDeliverable = useCallback(
    (line: CampaignLineWorkspace) => {
      if (!gridEdit.isEditing || line.vendor_assignment_locked || line.accounting_posted || pendingAdd) return;
      const platformOptions = getCreatorConnectedPlatformOptions({
        creatorPlatformAccounts: line.creator_platform_accounts,
        assignment: line.assignment,
      });
      const defaultPlatform = platformOptions[0]?.value ?? "instagram";
      const defaultTypes = getDeliverableTypeCodesForPlatform(defaultPlatform);
      startAddTransition(async () => {
        const result = await createAssignmentDeliverableAction({
          campaign_id: campaignId,
          campaign_line_id: line.id,
          platform: defaultPlatform,
          deliverable_type: defaultTypes[0] ?? "other",
          quantity: 1,
          unit_cost: 0,
          unit_revenue: 0,
          revenue_vat_percent: line.revenue_vat_percent,
          cost_vat_percent: line.cost_vat_percent,
        });
        if (result.ok) {
          setExpandedIds((prev) => new Set(prev).add(line.id));
          router.refresh();
        }
      });
    },
    [campaignId, gridEdit.isEditing, pendingAdd, router]
  );

  const toggleLine = useCallback((lineId: string, selectable: boolean) => {
    if (!selectable) return;
    setSelectedLineIds((prev) => {
      const next = new Set(prev);
      if (next.has(lineId)) next.delete(lineId);
      else next.add(lineId);
      return next;
    });
  }, []);

  const toggleDeliverable = useCallback((deliverableId: string, lineId: string) => {
    setSelectedDeliverableIds((prev) => {
      const next = new Set(prev);
      if (next.has(deliverableId)) next.delete(deliverableId);
      else next.add(deliverableId);
      return next;
    });
    setSelectedLineIds((prev) => {
      if (!prev.has(lineId)) return prev;
      const next = new Set(prev);
      next.delete(lineId);
      return next;
    });
  }, []);

  const lineMeta = useMemo(() => {
    const map = new Map<string, AssignmentRowViewModel["meta"]>();
    for (const row of preparedRows) {
      map.set(row.lineId, row.meta);
    }
    return map;
  }, [preparedRows]);

  const selectionActions = useMemo(
    () =>
      resolveSelectionActions({
        selectedLineIds,
        selectedDeliverableIds,
        preparedRows: preparedRows.map((row) => ({
          lineId: row.lineId,
          group: row.group,
          meta: lineMeta.get(row.lineId),
        })),
        billingContext: sanitized.billing_context,
      }),
    [selectedLineIds, selectedDeliverableIds, preparedRows, lineMeta, sanitized.billing_context]
  );
  const {
    invoiceLineIds,
    invoiceDeliverableIds,
    hasInvoiceSelection,
    invoiceActionLabel,
    ioCoverage,
    vioLineIds,
    reviseVioLineIds,
    ungenerateIoLineIds,
  } = selectionActions;

  const emitInvoiceSelection = useCallback(() => {
    onInvoiceLines?.({
      line_ids: invoiceLineIds,
      deliverable_ids: invoiceDeliverableIds,
      post_ids: [],
    });
  }, [onInvoiceLines, invoiceLineIds, invoiceDeliverableIds]);

  const currencyWorkspace = useCampaignCurrency();
  const selectionTotals = useMemo((): AssignmentSelectionTotals => {
    const currencies = new Set<string>();
    let revenue = 0;
    let cost = 0;
    let gp = 0;
    let totalBilling = 0;
    const includedDeliverableIds = new Set(selectedDeliverableIds);
    for (const id of selectedLineIds) {
      const row = preparedRows.find((r) => r.lineId === id);
      if (!row) continue;
      for (const deliverable of row.group.deliverables) {
        includedDeliverableIds.add(deliverable.id);
      }
      const line = row.group.line;
      const revenueBeforeVat = Number(line.revenue_before_vat ?? line.revenue) || 0;
      const costBeforeVat = Number(line.cost_before_vat ?? line.cost) || 0;
      const billing = computeClientBilling({
        revenueBeforeVat,
        usageRightsAmount: Number(line.usage_rights_amount ?? 0),
        usageRightsCost: Number(line.usage_rights_cost ?? 0),
        agencyFeePercent: Number(line.agency_fee_percent ?? 0),
        vatPercent: Number(line.revenue_vat_percent ?? 0),
        vatExempt: Boolean(line.revenue_vat_exempt),
        costBeforeVat,
      });
      const source = resolveAssignmentLineCurrency(line);
      const target = currencyWorkspace?.currency_code ?? source;
      const convert = (amount: number) => creatorFxAmount(amount, { from: source, to: target,
        sourceRateToEgp: currencyWorkspace?.currency_rates?.[source] ?? 0,
        targetRateToEgp: currencyWorkspace?.currency_rates?.[target] ?? 0, directRates: currencyWorkspace?.currency_pair_rates,
        override: line.revenue_fx_override });
      revenue += convert(billing.revenueBeforeVat);
      const financials = aggregateCampaignDisplayFinancials({ lines: [line], displayCurrency: target, directRates: currencyWorkspace?.currency_pair_rates, rateToEgpByCurrency: new Map(Object.entries(currencyWorkspace?.currency_rates ?? { [source]: 1 })) });
      cost += financials.cost;
      gp += financials.gp;
      totalBilling += convert(billing.totalBilling);
      currencies.add(target);
    }
    return {
      count: selectedLineIds.size + selectedDeliverableIds.size,
      revenue,
      cost,
      gp,
      totalBilling,
      deliverables: includedDeliverableIds.size,
      currency: currencies.size === 1 ? [...currencies][0]! : null,
      currencyMixed: currencies.size > 1,
    };
  }, [selectedLineIds, selectedDeliverableIds, preparedRows, currencyWorkspace]);

  const calculatorLines = useMemo((): AssignmentCalculatorLine[] => {
    const rows: AssignmentCalculatorLine[] = [];
    for (const id of selectedLineIds) {
      const row = preparedRows.find((item) => item.lineId === id);
      if (!row) continue;
      const line = row.group.line;
      rows.push({
        lineId: line.id,
        name: row.displayName,
        cost: Number(line.cost_before_vat ?? line.cost) || 0,
        revenue: Number(line.revenue_before_vat ?? line.revenue) || 0,
        vatPercent: Number(line.revenue_vat_percent ?? 0) || 0,
        usage_rights_amount: Number(line.usage_rights_amount ?? 0) || 0,
        usage_rights_cost: Number(line.usage_rights_cost ?? 0) || 0,
        agency_fee_percent: Number(line.agency_fee_percent ?? 0) || 0,
        locked: Boolean(line.vendor_assignment_locked),
      });
    }
    return rows;
  }, [selectedLineIds, preparedRows]);

  const selectableLineIds = useMemo(
    () => preparedRows.filter((r) => r.meta.rowSelectable).map((r) => r.lineId),
    [preparedRows]
  );

  const allSelectableSelected =
    selectableLineIds.length > 0 &&
    selectableLineIds.every((id) => selectedLineIds.has(id));
  const someSelectableSelected = selectableLineIds.some((id) => selectedLineIds.has(id));
  const headerSelectRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (headerSelectRef.current) {
      headerSelectRef.current.indeterminate =
        someSelectableSelected && !allSelectableSelected;
    }
  }, [someSelectableSelected, allSelectableSelected]);

  const selectAllLines = useCallback(() => {
    setSelectedLineIds(new Set(selectableLineIds));
  }, [selectableLineIds]);

  const clearSelection = useCallback(() => {
    setSelectedLineIds(new Set());
    setCalculatorOpen(false);
  }, []);

  const hasSelection = selectionTotals.count > 0;
  const showFloatingBar = gates.enableFooter && hasSelection;

  if (preparedRows.length === 0) {
    if (hierarchy.load_error) {
      return (
        <p className="px-3 py-6 text-sm text-destructive">
          Assignment data could not be loaded: {hierarchy.load_error}
        </p>
      );
    }
    return (
      <AssignmentsEmptyState
        campaignId={campaignId}
        onCreateAssignment={onCreateAssignment}
      />
    );
  }

  return (
    <div
      className={cn(
        OPERATIONAL_TABLE_FONT,
        "min-w-0 space-y-2",
        operationalFloatingBarContentClass(showFloatingBar)
      )}
    >
      {audienceView === "client" ? (
        <div className="rounded-lg border border-[var(--brand-product)]/25 bg-[var(--brand-product)]/5 px-3 py-2 text-xs text-foreground">
          Client preview — showing campaign assignments as your client sees them. Internal
          cost, margin, vendor IO, billing controls, and deliverable editing are hidden.
        </div>
      ) : null}
      <div className={cn(SAFE_GRID_SHELL, "overflow-x-auto")}>
        <div
          className={SAFE_GRID_TABLE}
          data-assignment-parent-grid
          style={{
            minWidth: Math.max(parentTableMinWidthPx, 1300),
            ["--cols" as string]: gridCols,
          }}
        >
          <AssignmentGridRow columnOrder={visibleParentColumns} cols={gridCols} className={cn("tw-hr", SAFE_GRID_HEAD)}>
              {col("select") ? (
                <AssignmentGridCell header columnId="select" className={cn(SAFE_GRID_TH, SAFE_GRID_CONTROL_CELL)}>
                  {gates.enableCheckboxes ? (
                    <input
                      ref={headerSelectRef}
                      type="checkbox"
                      className={SAFE_GRID_CHECKBOX}
                      checked={allSelectableSelected}
                      disabled={selectableLineIds.length === 0}
                      onChange={() => {
                        if (allSelectableSelected) clearSelection();
                        else selectAllLines();
                      }}
                      aria-label="Select all assignments"
                      title="Select all assignments"
                    />
                  ) : null}
                </AssignmentGridCell>
              ) : null}
              {col("assignment") ? (
                <AssignmentGridCell header columnId="assignment" className={cn(SAFE_GRID_TH, "min-w-[160px]")}>
                  {col("creator") ? HIERARCHY_COLUMN_LABELS.assignment : "Creator / assignment"}
                </AssignmentGridCell>
              ) : null}
              {col("creator") ? (
                <AssignmentGridCell header columnId="creator" className={cn(SAFE_GRID_TH, "w-[108px] max-w-[120px]")}>
                  {HIERARCHY_COLUMN_LABELS.creator}
                </AssignmentGridCell>
              ) : null}
              {col("platforms") ? (
                <AssignmentGridCell header columnId="platforms" className={SAFE_GRID_TH}>{HIERARCHY_COLUMN_LABELS.platforms}</AssignmentGridCell>
              ) : null}
              {col("deliverables") ? (
                <AssignmentGridCell header columnId="deliverables" className={SAFE_GRID_TH}>{HIERARCHY_COLUMN_LABELS.deliverables}</AssignmentGridCell>
              ) : null}
              {col("fullDescription") ? (
                <AssignmentGridCell header
                  columnId="fullDescription"
                  className={cn(SAFE_GRID_TH, "min-w-[160px] max-w-[220px]")}
                >
                  {HIERARCHY_COLUMN_LABELS.fullDescription}
                </AssignmentGridCell>
              ) : null}
              {col("plannedDate") ? (
                <AssignmentGridCell header columnId="plannedDate" className={SAFE_GRID_TH}>{HIERARCHY_COLUMN_LABELS.plannedDate}</AssignmentGridCell>
              ) : null}
              {col("postingDates") ? (
                <AssignmentGridCell header columnId="postingDates" className={SAFE_GRID_TH}>{HIERARCHY_COLUMN_LABELS.postingDates}</AssignmentGridCell>
              ) : null}
              {col("costCurrency") ? (
                <AssignmentGridCell header columnId="costCurrency" className={SAFE_GRID_TH}>{HIERARCHY_COLUMN_LABELS.costCurrency}</AssignmentGridCell>
              ) : null}
              {gates.showInternalFinancials && col("cost") ? (
                <AssignmentGridCell header columnId="cost" className={cn(SAFE_GRID_TH, ASSIGNMENT_GRID_MONEY_COL)}>
                  {HIERARCHY_COLUMN_LABELS.cost}
                </AssignmentGridCell>
              ) : null}
              {gates.showInternalFinancials && col("usageRightsCost") ? (
                <AssignmentGridCell header columnId="usageRightsCost" className={cn(SAFE_GRID_TH, ASSIGNMENT_GRID_MONEY_COL)}>
                  {HIERARCHY_COLUMN_LABELS.usageRightsCost}
                </AssignmentGridCell>
              ) : null}
              {gates.showInternalFinancials && (["costVatPercent","costVat","costTotal"] as const).map(id=>col(id)?<AssignmentGridCell key={id} header columnId={id} className={cn(SAFE_GRID_TH,ASSIGNMENT_GRID_MONEY_COL)}>{HIERARCHY_COLUMN_LABELS[id]}</AssignmentGridCell>:null)}
              {col("revenue") ? (
                <AssignmentGridCell header columnId="revenue" className={cn(SAFE_GRID_TH, ASSIGNMENT_GRID_MONEY_COL)}>
                  {HIERARCHY_COLUMN_LABELS.revenue}
                </AssignmentGridCell>
              ) : null}
              {col("usageRights") ? (
                <AssignmentGridCell header columnId="usageRights" className={cn(SAFE_GRID_TH, ASSIGNMENT_GRID_MONEY_COL)}>
                  {HIERARCHY_COLUMN_LABELS.usageRights}
                </AssignmentGridCell>
              ) : null}
              {col("agencyFeePercent") ? (
                <AssignmentGridCell header columnId="agencyFeePercent" className={cn(SAFE_GRID_TH, ASSIGNMENT_GRID_VAT_COL)}>
                  {HIERARCHY_COLUMN_LABELS.agencyFeePercent}
                </AssignmentGridCell>
              ) : null}
              {col("agencyFee") ? (
                <AssignmentGridCell header columnId="agencyFee" className={cn(SAFE_GRID_TH, ASSIGNMENT_GRID_MONEY_COL)}>
                  {HIERARCHY_COLUMN_LABELS.agencyFee}
                </AssignmentGridCell>
              ) : null}
              {col("revenueVatPercent") ? <AssignmentGridCell header columnId="revenueVatPercent" className={SAFE_GRID_TH}>Rev VAT %</AssignmentGridCell> : null}
              {col("vat") ? (
                <AssignmentGridCell header columnId="vat" className={cn(SAFE_GRID_TH, ASSIGNMENT_GRID_VAT_COL)}>
                  {HIERARCHY_COLUMN_LABELS.vat}
                </AssignmentGridCell>
              ) : null}
              {col("totalBilling") ? (
                <AssignmentGridCell header columnId="totalBilling" className={cn(SAFE_GRID_TH, ASSIGNMENT_GRID_MONEY_COL)}>
                  {HIERARCHY_COLUMN_LABELS.totalBilling}
                </AssignmentGridCell>
              ) : null}
              {gates.showInternalFinancials && col("gp") ? (
                <AssignmentGridCell header columnId="gp" className={cn(SAFE_GRID_TH, ASSIGNMENT_GRID_MONEY_COL)}>
                  {HIERARCHY_COLUMN_LABELS.gp}
                </AssignmentGridCell>
              ) : null}
              {gates.showInternalFinancials && col("fxGainLoss") && <AssignmentGridCell header columnId="fxGainLoss" className={SAFE_GRID_TH}>FX Gain/Loss</AssignmentGridCell>}
              {gates.showInternalFinancials && col("margin") ? (
                <AssignmentGridCell header columnId="margin" className={cn(SAFE_GRID_TH, ASSIGNMENT_GRID_MONEY_COL)}>
                  {HIERARCHY_COLUMN_LABELS.margin}
                </AssignmentGridCell>
              ) : null}
              {col("opsStatus") ? (
                <AssignmentGridCell header columnId="opsStatus" className={SAFE_GRID_TH}>
                  {audienceView === "client" ? "Status" : HIERARCHY_COLUMN_LABELS.opsStatus}
                </AssignmentGridCell>
              ) : null}
              {gates.showInternalBilling && col("billing") ? (
                <AssignmentGridCell header columnId="billing" className={SAFE_GRID_TH}>{HIERARCHY_COLUMN_LABELS.billing}</AssignmentGridCell>
              ) : null}
              {gates.showInternalFinancials && col("payout") ? (
                <AssignmentGridCell header columnId="payout" className={SAFE_GRID_TH}>{HIERARCHY_COLUMN_LABELS.payout}</AssignmentGridCell>
              ) : null}
              {gates.enableEditActions && col("actions") ? (
                <AssignmentGridCell header columnId="actions" className={cn(SAFE_GRID_TH, "w-10")} />
              ) : null}
          </AssignmentGridRow>
          {preparedRows.map((row) => {
            const line = row.group.line;
            const gates = { ...resolveAssignmentsGridGates(audienceView), enableEditActions: resolveAssignmentsGridGates(audienceView).enableEditActions && !line.accounting_posted };
            const clientBilling = assignmentClientBilling(line);
            const expanded = gates.enableExpansion && expandedIds.has(row.lineId);
            const meta = row.meta;
            const selectable = gates.enableCheckboxes && meta.rowSelectable;
            const deliverables = Array.isArray(row.group.deliverables)
              ? row.group.deliverables
              : [];
            const lineCurrency = resolveAssignmentLineCurrency(line);
            return (
              <AssignmentPostedRowBoundary key={row.lineId} locked={Boolean(line.accounting_posted)}>
                    {tryRenderRowCells(row.lineId, parentColSpan, () => (
                      <AssignmentGridRow
                        cols={gridCols}
                        columnOrder={visibleParentColumns}
                        className={cn(
                          "tw-r",
                          SAFE_GRID_PARENT_ROW,
                          selectedLineIds.has(row.lineId) && "sel",
                          expanded && SAFE_GRID_PARENT_ROW_EXPANDED
                        )}
                        data-mobile-details={mobileDetailIds.has(row.lineId) || gridEdit.isEditing ? "open" : "closed"}
                        data-line-id={row.lineId}
                        data-accounting-posted={line.accounting_posted ? "true" : undefined}
                        title={line.accounting_posted ? "Posted to Accounting — unpost to unlock this assignment" : undefined}
                        data-selected={selectedLineIds.has(row.lineId) ? "true" : undefined}
                        tabIndex={gates.enableEditActions ? 0 : undefined}
                        data-assignment-editor-selected={commercialPane.selected?.lineId === line.id && !commercialPane.selected.deliverableId ? "true" : undefined}
                        onClick={event => { if (!(event.target as HTMLElement).closest("button,a,input,select,textarea,[role=button]")) commercialPane.open({ lineId: line.id }); }}
                        onKeyDown={event => { if (event.target === event.currentTarget && event.key === "Enter") { event.preventDefault(); commercialPane.open({ lineId: line.id }); } }}
                      >
                        {col("select") ? (
                          <AssignmentGridCell columnId="select" className={SAFE_GRID_CONTROL_CELL}>
                            {selectable ? (
                              <input
                                type="checkbox"
                                className={SAFE_GRID_CHECKBOX}
                                checked={selectedLineIds.has(row.lineId)}
                                onChange={() => toggleLine(row.lineId, selectable)}
                                aria-label={`Select ${row.displayName}`}
                                title={`Select ${row.displayName}`}
                              />
                            ) : null}
                          </AssignmentGridCell>
                        ) : null}
                        {col("assignment") ? (
                        <AssignmentGridCell columnId="assignment" className={cn(SAFE_GRID_TD, "thinkway-campaign-asgn-assignment-cell")}>
                          <div className="flex min-w-0 items-center gap-1.5">
                            {gates.enableExpansion && col("expand") ? (
                              <AssignmentExpandToggle
                                expanded={expanded}
                                onToggle={() => {
                                  setExpandedIds((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(row.lineId)) next.delete(row.lineId);
                                    else next.add(row.lineId);
                                    return next;
                                  });
                                }}
                                ariaLabel={`${expanded ? "Collapse" : "Expand"} ${row.displayName}`}
                              />
                            ) : null}
                            {gridEdit.isEditing &&
                            gates.enableEditActions &&
                            !line.vendor_assignment_locked ? (
                              <AssignmentRowCircleControl
                                kind="add"
                                disabled={pendingAdd || gridEdit.saving}
                                label={`Add deliverable to ${row.displayName}`}
                                onClick={() => addChildDeliverable(line)}
                              />
                            ) : null}
                            <div className="min-w-0 flex-1 text-left">
                              {!col("creator") && <AssignmentCreatorCell name={line.influencer_name ?? row.displayName} avatarUrl={line.creator_avatar_url ?? line.influencer_avatar_url ?? line.creator_profile_image_url} handle={resolveAssignmentPrimaryHandle(line)} onClick={onOpenInfluencerDetail ? () => onOpenInfluencerDetail(row.group, row) : undefined} />}
                              <p className="tw-id">
                                <DocumentNumber value={line.document_number} />
                                {line.accounting_posted && <Badge variant="outline" className="ml-2 border-slate-300 bg-slate-100 text-slate-600">Posted</Badge>}
                                {(line.went_live_date || row.group.deliverables.some(d => d.workflow_status === "posted" || d.posts.some(p => p.workflow_status === "posted"))) && <Badge variant="outline" className="ml-2 campaign-went-live-badge">Went live</Badge>}
                              </p>
                              {gates.showInternalFinancials &&
                              (campaignPoExceeded || line.po_over_consumed) ? (
                                <Badge
                                  variant="outline"
                                  className="mt-1 border-amber-500/60 text-[10px] text-amber-800 dark:text-amber-200"
                                >
                                  PO exceeded
                                </Badge>
                              ) : null}
                            </div>
                          </div>
                        </AssignmentGridCell>
                        ) : null}
                        {col("creator") ? (
                        <AssignmentGridCell
                          columnId="creator"
                          className={cn(SAFE_GRID_TD, "w-[108px] max-w-[120px]")}
                        >
                          {line.assignment?.platforms.some(p => p.platform === "other" && p.deliverables.includes("other_service")) ? <div className="space-y-1"><span className="rounded bg-muted px-2 py-1 text-xs font-semibold">Others</span><button type="button" className="block text-left text-sm font-medium text-primary" onClick={() => onOpenInfluencerDetail?.(row.group, row)}>{line.influencer_name ?? row.displayName}</button></div> : line.influencer_name || row.displayName ? (
                            <AssignmentCreatorCell
                              name={line.influencer_name ?? row.displayName}
                              avatarUrl={
                                line.creator_avatar_url ??
                                line.influencer_avatar_url ??
                                line.creator_profile_image_url
                              }
                              profileUrl={
                                line.creator_platform_accounts.find((account) =>
                                  Boolean(account.profile_url?.trim())
                                )?.profile_url ??
                                line.assignment?.platforms.find((platform) =>
                                  Boolean(platform.profile_url?.trim())
                                )?.profile_url ??
                                null
                              }
                              handle={resolveAssignmentPrimaryHandle(line)}
                              onClick={
                                onOpenInfluencerDetail
                                  ? () => onOpenInfluencerDetail(row.group, row)
                                  : undefined
                              }
                            />
                          ) : (
                            "—"
                          )}
                        </AssignmentGridCell>
                        ) : null}
                        {col("platforms") ? (
                          <AssignmentGridCell columnId="platforms" className={SAFE_GRID_TD}>
                            <AssignmentPlatformPills platforms={row.platforms} />
                          </AssignmentGridCell>
                        ) : null}
                        {col("deliverables") ? (
                          <AssignmentGridCell columnId="deliverables" className={cn(SAFE_GRID_TD, SAFE_GRID_AMOUNT)}>
                            {!col("fullDescription") && <AssignmentFullDescriptionCell campaignId={campaignId} lineId={line.id} value={line.description} readOnly={!gates.enableEditActions} />}
                            <span className="wr-secondary">{row.rollups.deliverable_count} contracted units</span>
                          </AssignmentGridCell>
                        ) : null}
                        {col("fullDescription") ? (
                          <AssignmentGridCell
                            columnId="fullDescription"
                            className={cn(SAFE_GRID_TD, "min-w-[160px] max-w-[220px] align-top")}
                          >
                            <AssignmentFullDescriptionCell
                              campaignId={campaignId}
                              lineId={line.id}
                              value={line.description}
                              readOnly={!gates.enableEditActions}
                            />
                          </AssignmentGridCell>
                        ) : null}
                        {col("plannedDate") ? (
                          <AssignmentGridCell columnId="plannedDate" className={cn(SAFE_GRID_TD, "text-center text-muted-foreground")} suppressHydrationWarning>
                            {row.plannedPostingSummary}
                          </AssignmentGridCell>
                        ) : null}
                        {col("postingDates") ? (
                          <AssignmentGridCell
                            columnId="postingDates"
                            className={cn(
                              SAFE_GRID_TD,
                              "text-center",
                              row.postingSummary === "not set"
                                ? "tw-miss"
                                : "tw-dt text-muted-foreground"
                            )}
                            suppressHydrationWarning
                          >
                            {row.postingSummary}
                          </AssignmentGridCell>
                        ) : null}
                        {col("costCurrency") ? (
                          <AssignmentGridCell columnId="costCurrency" className={cn(SAFE_GRID_TD, "text-center text-[10px] font-medium text-foreground/80")}>
                            {resolveAssignmentLineCurrencyDisplay(line)}
                          </AssignmentGridCell>
                        ) : null}
                        {gates.showInternalFinancials && col("cost") ? (
                          <AssignmentGridCell columnId="cost" className={cn(SAFE_GRID_TD, ASSIGNMENT_GRID_MONEY_COL)}>
                            <AssignmentHighlightAmount
                              variant="cost"
                              className={operationalZeroClass(line.cost_before_vat)}
                            >
                              {<CampaignLineFinancial line={line} metric="cost" />}
                            </AssignmentHighlightAmount>
                          </AssignmentGridCell>
                        ) : null}
                        {gates.showInternalFinancials && col("usageRightsCost") ? (
                          <AssignmentGridCell columnId="usageRightsCost" className={cn(SAFE_GRID_TD, ASSIGNMENT_GRID_MONEY_COL, SAFE_GRID_AMOUNT, operationalZeroClass(line.usage_rights_cost))}>
                            {campaignMoney(line.usage_rights_cost, resolveAssignmentLineCurrency(line), line.cost_fx_override)}
                          </AssignmentGridCell>
                        ) : null}
                        {gates.showInternalFinancials && (["costVatPercent", "costVat", "costTotal"] as const).map(id => col(id) ? <AssignmentGridCell key={id} columnId={id} className={cn(SAFE_GRID_TD, SAFE_GRID_AMOUNT)}>{id === "costVatPercent" ? `${Number(line.cost_vat_exempt ? 0 : line.cost_vat_percent ?? 0).toFixed(1)}%` : campaignMoney(id === "costVat" ? line.cost_vat_amount : line.cost_after_vat, resolveAssignmentLineCurrency(line), line.cost_fx_override)}</AssignmentGridCell> : null)}
                        {col("revenue") ? (
                          <AssignmentGridCell columnId="revenue" className={cn(SAFE_GRID_TD, ASSIGNMENT_GRID_MONEY_COL)}>
                            <AssignmentHighlightAmount
                              variant="rev"
                              className={operationalZeroClass(row.rollups.revenue)}
                            >
                              {campaignMoney(row.rollups.revenue, resolveAssignmentLineCurrency(line), line.revenue_fx_override)}
                            </AssignmentHighlightAmount>
                          </AssignmentGridCell>
                        ) : null}
                        {col("usageRights") ? (
                          <AssignmentGridCell columnId="usageRights" className={cn(SAFE_GRID_TD, ASSIGNMENT_GRID_MONEY_COL, SAFE_GRID_AMOUNT, operationalZeroClass(line.usage_rights_amount))}>
                            {campaignMoney(line.usage_rights_amount, resolveAssignmentLineCurrency(line), line.revenue_fx_override)}
                          </AssignmentGridCell>
                        ) : null}
                        {col("agencyFeePercent") ? (
                          <AssignmentGridCell columnId="agencyFeePercent" className={cn(SAFE_GRID_TD, ASSIGNMENT_GRID_VAT_COL, SAFE_GRID_AMOUNT, "text-muted-foreground")}>
                            {formatPercent(line.agency_fee_percent)}
                          </AssignmentGridCell>
                        ) : null}
                        {col("agencyFee") ? (
                          <AssignmentGridCell columnId="agencyFee" className={cn(SAFE_GRID_TD, ASSIGNMENT_GRID_MONEY_COL, SAFE_GRID_AMOUNT, operationalZeroClass(line.agency_fee_amount))}>
                            {campaignMoney(line.agency_fee_amount, resolveAssignmentLineCurrency(line), line.revenue_fx_override)}
                          </AssignmentGridCell>
                        ) : null}
                        {col("revenueVatPercent") ? <AssignmentGridCell columnId="revenueVatPercent" className={cn(SAFE_GRID_TD, SAFE_GRID_AMOUNT)}>{Number(line.revenue_vat_exempt ? 0 : line.revenue_vat_percent ?? 0).toFixed(1)}%</AssignmentGridCell> : null}
{col("vat") ? (
                          <AssignmentGridCell columnId="vat" className={cn(SAFE_GRID_TD, ASSIGNMENT_GRID_VAT_COL, SAFE_GRID_AMOUNT, operationalZeroClass(line.revenue_vat_amount))}>
                            {campaignMoney(clientBilling.vatAmount, resolveAssignmentLineCurrency(line), line.revenue_fx_override)}
                          </AssignmentGridCell>
                        ) : null}
                        {col("totalBilling") ? (
                          <AssignmentGridCell columnId="totalBilling" className={cn(SAFE_GRID_TD, ASSIGNMENT_GRID_MONEY_COL)}>
                            <AssignmentHighlightAmount
                              variant="billing"
                              className={operationalZeroClass(line.revenue_after_vat)}
                            >
                              {campaignMoney(clientBilling.totalBilling, resolveAssignmentLineCurrency(line), line.revenue_fx_override)}
                            </AssignmentHighlightAmount>
                          </AssignmentGridCell>
                        ) : null}
                        {gates.showInternalFinancials && col("gp") ? (
                          <AssignmentGridCell
                            columnId="gp"
                            className={cn(
                              SAFE_GRID_HIGHLIGHT_GP,
                              ASSIGNMENT_GRID_MONEY_COL,
                              operationalZeroClass(row.rollups.gp)
                            )}
                          >
                            {<CampaignLineFinancial line={line} metric="gp" />}
                          </AssignmentGridCell>
                        ) : null}
                        {gates.showInternalFinancials && col("fxGainLoss") && <AssignmentGridCell columnId="fxGainLoss" className={cn(SAFE_GRID_TD, SAFE_GRID_AMOUNT)}><CampaignLineFinancial line={line} metric="fx_gain_loss" /></AssignmentGridCell>}
                        {gates.showInternalFinancials && col("margin") ? (
                          <AssignmentGridCell
                            columnId="margin"
                            className={cn(
                              SAFE_GRID_TD,
                              ASSIGNMENT_GRID_MONEY_COL,
                              operationalMarginAmountClass(row.rollups.margin_percent)
                            )}
                          >
                            {<CampaignLineFinancial line={line} metric="margin_percent" />}
                          </AssignmentGridCell>
                        ) : null}
                        {col("opsStatus") ? (
                        <AssignmentGridCell columnId="opsStatus" className={SAFE_GRID_TD}>
                          {gates.enablePills ? (
                            <AssignmentOpsStatusBadge status={row.operationalStatus} />
                          ) : (
                            row.opsStatusLabel
                          )}
                        </AssignmentGridCell>
                        ) : null}
                        {gates.showInternalBilling && col("billing") ? (
                          <AssignmentGridCell columnId="billing" className={SAFE_GRID_TD}>
                            <AssignmentLineBillingBadge lineBillingStatus={row.lineBillingStatus} />
                          </AssignmentGridCell>
                        ) : null}
                        {gates.showInternalFinancials && col("payout") ? (
                          <AssignmentGridCell columnId="payout" className={SAFE_GRID_TD}>
                            {line.vendor_io_document_number ? (
                              <DocumentNumber
                                value={line.vendor_io_document_number}
                                className="text-[10px] text-[var(--camp-blue)]"
                              />
                            ) : (
                              "—"
                            )}
                          </AssignmentGridCell>
                        ) : null}
                        {gates.enableEditActions && col("actions") ? (
                          <AssignmentGridCell columnId="actions" className={cn(SAFE_GRID_TD, "text-center")}>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="mx-auto size-7" aria-label={`Actions for ${line.name}`}><MoreHorizontalIcon className="size-3.5" /></Button></DropdownMenuTrigger>
                              <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()} onCloseAutoFocus={(event) => {
                                // The editor owns focus after opening; restoring it to this trigger dismisses the sheet.
                                if (openingAssignmentEditor.current) { event.preventDefault(); openingAssignmentEditor.current = false; }
                              }}>
                                <DropdownMenuItem onSelect={() => { openingAssignmentEditor.current = true; onEditLine(line); }}>Replace creator / edit</DropdownMenuItem>
                                <DropdownMenuItem variant="destructive" onSelect={() => setRemovingLine(line)}>Remove from campaign</DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </AssignmentGridCell>
                        ) : null}
                        <div role="gridcell" className="assignment-mobile-details-toggle">
                          <button type="button" aria-expanded={mobileDetailIds.has(row.lineId) || gridEdit.isEditing}
                            disabled={gridEdit.isEditing}
                            aria-label={(mobileDetailIds.has(row.lineId) ? "Hide" : "Show") + " details for " + row.displayName}
                            onClick={() => setMobileDetailIds(previous => { const next = new Set(previous); if (next.has(row.lineId)) next.delete(row.lineId); else next.add(row.lineId); return next; })}>
                            {mobileDetailIds.has(row.lineId) || gridEdit.isEditing ? "Hide details" : "Show details"}
                          </button>
                        </div>
                      </AssignmentGridRow>
                    ))}
                    {expanded && gates.enableDeliverableChildren ? (
                      <AssignmentSafeDeliverableRows
                        campaignId={campaignId}
                        line={line}
                        deliverables={deliverables}
                        currency={lineCurrency}
                        parentColSpan={parentColSpan}
                        gridCols={gridCols}
                        parentTrackIds={visibleParentColumns}
                        selectedIds={selectedDeliverableIds}
                        onToggleDeliverable={(deliverableId) =>
                          toggleDeliverable(deliverableId, row.lineId)
                        }
                        showSelection={
                          (line.assignment?.pricing_mode ?? "package") === "per_deliverable"
                        }
                        showExpandColumn={false}
                        leadingParentColumnIds={childGridAlignment.leadingParentColumnIds}
                        fallbackLeadingWidths={childGridAlignment.fallbackLeadingWidths}
                        fallbackChildTableWidthPx={childGridAlignment.fallbackChildTableWidthPx}
                      />
                    ) : null}
              </AssignmentPostedRowBoundary>
            );
          })}
        </div>
      </div>

      {quickActionsContainer && createPortal(<AssignmentQuickActions campaignId={campaignId} hierarchy={hierarchy} selectedIds={[...selectedLineIds]} onSaved={() => { resetOperationalUiState(); router.refresh(); }} onCommand={action => {
        if (action === "select") selectAllLines();
        if (action === "clear") { clearSelection(); setSelectedDeliverableIds(new Set()); }
        if (action === "expand") setExpandedIds(new Set(preparedRows.map(row => row.lineId)));
        if (action === "collapse") setExpandedIds(new Set());
        if (action === "pricing") setCalculatorOpen(true);
      }} />, quickActionsContainer)}
      {removingLine ? <RemoveAssignmentDialog campaignId={campaignId} lineId={removingLine.id} name={removingLine.name} onClose={() => { setRemovingLine(null); setSelectedLineIds(new Set()); }} /> : null}

      {gates.enableFooter ? (
        <FloatingSelectionBar
          campaignId={campaignId}
          totals={selectionTotals}
          selectedLineIds={[...selectedLineIds]}
          selectableLineCount={selectableLineIds.length}
          onSelectAll={selectAllLines}
          onClearSelection={clearSelection}
          vioLineIds={vioLineIds}
          reviseVioLineIds={reviseVioLineIds}
          ungenerateIoLineIds={ungenerateIoLineIds}
            ungenerateBlockedReason={preparedRows.find(row => selectedLineIds.has(row.lineId) && row.group.line.vendor_io_reopen_reason)?.group.line.vendor_io_reopen_reason}
          invoiceLineIds={invoiceLineIds}
          onGenerateInvoice={emitInvoiceSelection}
          hasInvoiceSelection={hasInvoiceSelection}
          invoiceActionLabel={invoiceActionLabel}
          invoicePending={invoicePending}
          ioCoverage={ioCoverage}
          onAfterOperationalMutation={() => {
            resetOperationalUiState();
          }}
          onRemoveCreator={gates.enableEditActions && selectedLineIds.size === 1 ? () => {
            const group = hierarchy.groups.find(group => selectedLineIds.has(group.line.id));
            if (group) setRemovingLine(group.line);
          } : undefined}
          onReplaceCreator={gates.enableEditActions && selectedLineIds.size === 1 ? () => {
            const group = hierarchy.groups.find(group => selectedLineIds.has(group.line.id));
            if (group) onEditLine(group.line);
          } : undefined}
          onOpenCalculator={() => setCalculatorOpen(true)}
        />
      ) : null}
      <AssignmentPricingCalculator
        campaignId={campaignId}
        currency={(selectionTotals.currency ?? hierarchy.currency_code ?? "EGP").toUpperCase()}
        currencyMixed={selectionTotals.currencyMixed}
        lines={calculatorLines}
        open={calculatorOpen && calculatorLines.length > 0}
        onClose={() => setCalculatorOpen(false)}
        onApplied={() => {
          resetOperationalUiState();
          setCalculatorOpen(false);
        }}
      />
    </div>
  );
}
