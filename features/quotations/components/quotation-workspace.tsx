"use client";
import { MediaRecordNavigator } from "@/components/navigation/media-record-navigator";
import { openDocumentPreview } from "@/lib/navigation/preview-navigation";
import { ThinkwayRouteLoading } from "@/components/layout/thinkway-page-loader";
import { WorkspaceUndoProvider } from "@/lib/productivity/workspace-undo";
import { useLiveQuotationEnrichment } from "./use-live-quotation-enrichment";
import { appendProposalOptions, type ProposalOption } from "@/features/quotations/export/proposal-options";
import { isQuotationListTemplate } from "@/features/quotations/export/quotation-template";
import { QuotationCreatorOrderDialog } from "./quotation-creator-order-dialog";
import { quotationOrderCreators } from "@/lib/quotations/quotation-creator-order";
import { needsQuotationSystemFx } from "@/lib/commercial/quotation-system-fx";
import { QuotationText, QuotationDesignLocaleProvider, useQuotationDesignLocale } from "./quotation-design-locale";
import { useQuotationStickyHeaders } from "./use-quotation-sticky-headers";
import { fetchQuotationItemCreatorDetail } from "@/features/quotations/lib/quotation-item-creator-detail";
import { stashCompareQueue } from "@/features/discovery/components/creator-compare/compare-storage";
import { MAX_CREATOR_COMPARE } from "@/lib/creators/creator-compare-bundle";
import { useEscapeClearSelection } from "@/lib/hooks/use-escape-clear-selection";

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { UserPlusIcon } from "lucide-react";
import { toast } from "sonner";

import { useConfirmDelete } from "@/components/shared/confirm-action-provider";
import { PlatformErrorBoundary } from "@/components/platform/error-boundary";
import {
  discoverySelectionFlyoutContentClass,
} from "@/features/discovery/components/design-system/discovery-selection-flyout";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { quotationPreviewPath } from "@/features/quotations/constants";
import { DocumentCreatorSelectionDialog } from "@/features/discovery/document-preview/document-creator-selection-dialog";
import {
  buildQuotationCreatorOptions,
  enrichQuotationCreatorOptionsWithLinkedPlatforms,
} from "@/features/discovery/document-preview/build-creator-options";
import { loadQuotationDisplayRate } from "@/features/discovery/document-preview/quotation-display-rate";
import type { QuotationDisplayRate } from "@/features/discovery/document-preview/quotation-display-rate";
import { QuotationDirectRatesContext } from "./quotation-direct-rates-context";
import { summarizeQuotationSelection } from "@/features/discovery/document-preview/document-selection-summary";
import { AddCreatorsToQuotationButton } from "@/features/quotations/components/add-creators-to-quotation-modal";
import { OtherServiceButton } from "@/features/other-services/other-service-button";
import type { QuotationCreatorsAddedResult } from "@/features/quotations/components/add-creators-to-quotation-modal";
import { useQuotationWorkspaceShortcuts } from "@/features/quotations/components/use-quotation-workspace-shortcuts";
import { QuotationTermsAccordion } from "@/features/quotations/components/quotation-terms-accordion";
import { QuotationCommercialMetricsBand } from "@/features/quotations/components/quotation-commercial-metrics-band";
import { QuotationWorkspaceHeader } from "@/features/quotations/components/quotation-workspace-header";
import { QuotationRateCardTools, QuotationRateCardToolbarButton } from "@/features/rate-cards/quotation-tools";
import { ConvertQuotationDialog } from "@/features/quotations/components/convert-quotation-dialog";
import { AppendQuotationCreatorDialog } from "@/features/quotations/components/append-quotation-creator-dialog";
import { QuotationClientReviewPanel } from "@/features/quotations/components/quotation-client-review-panel";
import {
  clientSelectionForItems,
  filterItemsByClientSelection,
  itemIdsForClientSelection,
  type QuotationClientReviewView,
  type QuotationClientSelectionFilter,
} from "@/features/quotations/quotation-client-review";
import { quotationItemClientCreatorId } from "@/features/client-workspace/quotation-item-creator-id";
import { setQuotationReviewCreatorsOnBehalfAction } from "@/features/client-workspace/actions/internal-quotation-review-selection-action";
import { QuotationDocumentSummary, QuotationClientSummary } from "./quotation-document-summary";
import { QuotationSetupWizard } from "@/features/quotations/components/quotation-setup-wizard";
import { QuotationLinesGrid } from "@/features/quotations/components/quotation-lines-grid";
import { QuotationSelectionBar } from "@/features/quotations/components/quotation-selection-bar";
import { QuotationPricingCalculatorPanel } from "@/features/quotations/components/quotation-pricing-calculator-panel";
import { useQuotationCreatorDetailSheet } from "@/features/quotations/hooks/use-quotation-creator-detail-sheet";
import type { QuotationCalcLineInput } from "@/lib/quotations/quotation-pricing-calculator";
import {
  QuotationManualSaveProvider,
  useQuotationManualSave,
} from "@/features/quotations/components/quotation-manual-save";
import {
  duplicateQuotationItems,
  createQuotationOption,
  removeQuotationItem,
  resolveCommercialRateToEgp,
  updateQuotationHeader,
} from "@/features/quotations/actions";
import { draftToLinePending } from "@/lib/quotations/commercial-workspace/stage-pending";
import {
  computeLiveQuotationTotals,
  hasQuotationGpConflict,
  computeQuotationDisplayTotals,
  computeQuotationRowComputed,
  draftFromQuotationItem,
  draftsFromItems,
  resolveQuotationHeaderCommercialTotals,
  originalCurrencyTotalsForDisplay,
  resolveQuotationRowDraft,
  type QuotationRowDraft,
} from "@/features/quotations/quotation-row-math";
import { resolveLiveTotalsDraft } from "@/features/quotations/quotation-pending-live-totals";
import { resolveCreatorTierLabel } from "@/lib/creators/creator-tier";
import { countUniqueQuotationCreators } from "@/lib/quotations/quotation-creator-options";
import { isOtherService } from "@/lib/commercial/other-service";
import {
  sortQuotationWorkspaceItems,
  type QuotationWorkspaceSortState,
} from "@/lib/quotations/quotation-workspace-sort";
import { shouldIncludeItemInLiveTotals } from "@/lib/quotations/quotation-collapse-package";
import { QuotationCommercialEntry } from "@/features/quotations/components/quotation-commercial-entry";
import { DeliverableFavoritesProvider, QuotationFavoriteButtons } from "./quotation-deliverable-favorites";
import {
  deliverableTypeLines,
  formatTypeLinesSummary,
  optionNumberLabel,
} from "@/lib/quotations/quotation-deliverable-types";
import {
  appendQuotationExportRevision,
  appendQuotationTemplateParam,
  type QuotationTemplateVariant,
} from "@/features/quotations/export/quotation-template";
import type {
  PromoteWizardOptions,
  QuotationDetail,
  QuotationFormOptions,
  QuotationItemRow,
} from "@/features/quotations/types";

function QuotationWorkspaceBody({
  detail,
  formOptions,
  promoteOptions,
  clientReview = null,
}: {
  detail: QuotationDetail;
  formOptions: QuotationFormOptions;
  promoteOptions: PromoteWizardOptions;
  clientReview?: QuotationClientReviewView | null;
}) {
  return (
    <QuotationDesignLocaleProvider><QuotationManualSaveProvider key={detail.id} quotationId={detail.id} status={detail.status} items={detail.items}>
      <QuotationRateCardTools detail={detail}><DeliverableFavoritesProvider>
      <QuotationWorkspaceContent
        detail={detail}
        formOptions={formOptions}
        promoteOptions={promoteOptions}
        clientReview={clientReview}
      />
      </DeliverableFavoritesProvider></QuotationRateCardTools>
    </QuotationManualSaveProvider></QuotationDesignLocaleProvider>
  );
}

function QuotationWorkspaceContent({
  detail: incomingDetail,
  formOptions,
  promoteOptions,
  clientReview,
}: {
  detail: QuotationDetail;
  formOptions: QuotationFormOptions;
  promoteOptions: PromoteWizardOptions;
  clientReview: QuotationClientReviewView | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { language } = useQuotationDesignLocale();
  const stickyHeadersRef = useQuotationStickyHeaders();
  const manualSave = useQuotationManualSave();
  // Server Actions may deliver intermediate snapshots while several lines save.
  // Retain the visible document until the complete save + refresh has finished.
  const [detail, setDisplayedDetail] = useState(incomingDetail);
  if (!manualSave.savePending && detail !== incomingDetail) setDisplayedDetail(incomingDetail);
  const [drafts, setDrafts] = useState(() => draftsFromItems(detail.items));
  const undoRevisionSeen = useRef(manualSave.undoRevision);
  useEffect(() => {
    if (undoRevisionSeen.current === manualSave.undoRevision) return;
    undoRevisionSeen.current = manualSave.undoRevision;
    setDrafts(Object.fromEntries(detail.items.map(item => {
      const pending = manualSave.getLinePendingPayload(item.id);
      const draft = draftFromQuotationItem(item);
      if (pending) {
        draft.mode = pending.mode ?? draft.mode;
        draft.cost = pending.cost ?? draft.cost;
        draft.revenue = pending.revenue ?? draft.revenue;
        draft.costCurrency = pending.cost_currency ?? draft.costCurrency;
        draft.gpPct = pending.gp_pct ?? draft.gpPct;
        draft.gpValue = pending.gp_value ?? draft.gpValue;
        draft.afPct = pending.af_pct ?? draft.afPct;
        if (pending.cost_fx_override !== undefined) draft.costFxOverride = pending.cost_fx_override;
        if (pending.revenue_fx_override !== undefined) draft.revenueFxOverride = pending.revenue_fx_override;
      }
      return [item.id, draft];
    })));
  }, [manualSave, detail.items]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [activeSection, setActiveSection] = useState("quotation-creators");
  const [creatorSearch, setCreatorSearch] = useState("");
  const deferredCreatorSearch = useDeferredValue(creatorSearch);
  const creatorSearchRef = useRef<HTMLInputElement>(null);
  useEscapeClearSelection(selectedIds.size > 0, () => setSelectedIds(new Set()));
  const [optimisticRemovedIds, setOptimisticRemovedIds] = useState<Set<string>>(
    () => new Set()
  );
  const [displayCurrency, setDisplayCurrency] = useState(
    () => (detail.currency || "EGP").toUpperCase()
  );
  const [foreignDisplay, setForeignDisplay] = useState(false);
  const [displayFxRateToEgp, setDisplayFxRateToEgp] = useState(1);
  const [displayRates, setDisplayRates] = useState<QuotationDisplayRate | null>(null);
  const [rateError, setRateError] = useState(false);
  const [rateAttempt, setRateAttempt] = useState(0);
  const directRates = displayRates?.currency === displayCurrency && displayRates.asOf === (detail.issue_date?.slice(0, 10) || null) ? displayRates.directRates : undefined;
  const [currencyPending, startCurrencyTransition] = useTransition();
  const [clientSelectionFilter, setClientSelectionFilter] =
    useState<QuotationClientSelectionFilter>("all");
  const [convertApprovedOpen, setConvertApprovedOpen] = useState(false);
  const [appendCreatorIds, setAppendCreatorIds] = useState<string[]>([]);
  const [convertSelectedIds, setConvertSelectedIds] = useState<string[] | undefined>();
  const [exportTemplate, setExportTemplate] = useState<QuotationTemplateVariant>("detailed");
  const [addCreatorsOpen, setAddCreatorsOpen] = useState(false);
  const [commercialWorkspaceOpen, setCommercialWorkspaceOpen] = useState(false);
  const [focusNewItemId, setFocusNewItemId] = useState<string | null>(null);
  const [creatorOrder, setCreatorOrder] = useState(detail.creatorListOrder);
  useEffect(() => setCreatorOrder(detail.creatorListOrder), [detail.creatorListOrder]);
  const [tableSort, setTableSort] = useState<QuotationWorkspaceSortState | null>(null);
  const [bulkPending, startBulkTransition] = useTransition();
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const confirmDelete = useConfirmDelete();

  useEffect(() => {
    setDisplayCurrency((detail.currency || "EGP").toUpperCase());
  }, [detail.currency]);

  useEffect(() => {
    let cancelled = false;
    void loadQuotationDisplayRate(displayCurrency, detail.issue_date).then((res) => {
      if (cancelled) return;
      setDisplayFxRateToEgp(res.rate);
      setDisplayRates(res);
      setRateError(false);
    }).catch(() => { if (!cancelled) setRateError(true); });
    return () => {
      cancelled = true;
    };
  }, [displayCurrency, detail.issue_date, rateAttempt]);

  useEffect(() => {
    setDrafts((prev) => {
      // After Save (no pending), rebuild from line Master so remount/refresh
      // cannot keep stale in-memory drafts that disagree with persisted SSOT.
      if (!manualSave.hasUnsavedChanges) {
        return draftsFromItems(detail.items);
      }
      const next = { ...prev };
      for (const item of detail.items) {
        if (!next[item.id]) next[item.id] = draftFromQuotationItem(item);
      }
      for (const id of Object.keys(next)) {
        if (!detail.items.some((item) => item.id === id)) delete next[id];
      }
      return next;
    });
    setSelectedIds((prev) => {
      const next = new Set([...prev].filter((id) => detail.items.some((i) => i.id === id)));
      return next;
    });
    setOptimisticRemovedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set(
        [...prev].filter((id) => detail.items.some((item) => item.id === id))
      );
      return next.size === prev.size ? prev : next;
    });
    // Only a new server snapshot may rebuild saved values. Clearing dirty state
    // happens before router.refresh completes and still has the old items here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.items]);

  const { liveItems, connectionDelayed } = useLiveQuotationEnrichment(detail.id, detail.items);
  const visibleItems = useMemo(
    () => liveItems.filter((item) => !optimisticRemovedIds.has(item.id)),
    [liveItems, optimisticRemovedIds]
  );

  const draftList = useMemo(
    () =>
      visibleItems
        .map((item) => resolveQuotationRowDraft(item, drafts[item.id]))
        .filter(Boolean),
    [visibleItems, drafts]
  );

  const creatorSearchIndex = useMemo(() => new Map(visibleItems.map(item => [item.id,
    [item.creator_name, item.handle, item.creator_profile_source?.displayName,
      item.creator_profile_source?.handle,
      ...(item.creator_profile_source?.platformAccounts ?? []).map(account => account.handle)]
      .filter(Boolean).join("\n").toLocaleLowerCase()
  ])), [visibleItems]);
  const normalizedCreatorSearch = deferredCreatorSearch.trim().replace(/^@+/, "").toLocaleLowerCase();
  const filteredItems = useMemo(
    () =>
      filterItemsByClientSelection(
        visibleItems,
        clientReview?.selectionState,
        clientReview ? clientSelectionFilter : "all"
      ).filter(item => {
        return !normalizedCreatorSearch || creatorSearchIndex.get(item.id)?.includes(normalizedCreatorSearch);
      }),
    [visibleItems, clientReview, clientSelectionFilter, normalizedCreatorSearch, creatorSearchIndex]
  );

  const pendingItemIds = useMemo(() => {
    const pending = new Set<string>();
    for (const item of visibleItems) {
      if (manualSave.isLinePending(item.id)) pending.add(item.id);
    }
    return pending;
  }, [visibleItems, manualSave]);

  const totalsDraftList = useMemo(
    () =>
      visibleItems
        .filter((item) => shouldIncludeItemInLiveTotals(item, visibleItems))
        .map((item) =>
          resolveLiveTotalsDraft(
            item,
            drafts[item.id],
            manualSave.getLinePendingPayload(item.id)
          )
        ),
    [visibleItems, drafts, pendingItemIds, manualSave]
  );

  const totals = useMemo(
    () => resolveQuotationHeaderCommercialTotals(computeLiveQuotationTotals(totalsDraftList)),
    [totalsDraftList]
  );

  const savedTotals = useMemo(() => {
    const savedDraftList = visibleItems
      .filter((item) => shouldIncludeItemInLiveTotals(item, visibleItems))
      .map((item) => draftFromQuotationItem(item));
    return resolveQuotationHeaderCommercialTotals(computeLiveQuotationTotals(savedDraftList));
  }, [visibleItems]);

  const originalTotals = useMemo(
    () => originalCurrencyTotalsForDisplay(totalsDraftList, foreignDisplay ? "FOREIGN" : displayCurrency),
    [totalsDraftList, displayCurrency, foreignDisplay]
  );

  const sortedFilteredItems = useMemo(
    () =>
      tableSort ? sortQuotationWorkspaceItems(filteredItems, tableSort, {
        drafts,
        pendingItemIds,
      }) : quotationOrderCreators(filteredItems, creatorOrder).flatMap(group => group.items),
    [filteredItems, tableSort, drafts, pendingItemIds, creatorOrder]
  );

  const uniqueCreatorCount = useMemo(
    () => countUniqueQuotationCreators(visibleItems),
    [visibleItems]
  );

  const approvedItemIds = useMemo(
    () =>
      clientReview
        ? itemIdsForClientSelection(visibleItems, clientReview.selectionState, "accepted")
        : [],
    [clientReview, visibleItems]
  );

  function selectByClientState(state: "accepted" | "in_review") {
    if (!clientReview) return;
    setSelectedIds(new Set(itemIdsForClientSelection(visibleItems, clientReview.selectionState, state)));
  }

  function acceptUnderReviewOnBehalf() {
    if (!clientReview) return;
    const selectedUnderReview = visibleItems.filter(
      (item) =>
        selectedIds.has(item.id) &&
        clientSelectionForItems([item], clientReview.selectionState) === "in_review"
    );
    const source =
      selectedUnderReview.length > 0
        ? selectedUnderReview
        : visibleItems.filter(
            (item) => clientSelectionForItems([item], clientReview.selectionState) === "in_review"
          );
    const creatorIds = [...new Set(source.map((item) => quotationItemClientCreatorId(item)))];
    if (creatorIds.length === 0) {
      toast.error("No under-review creators to approve.");
      return;
    }
    startBulkTransition(async () => {
      const result = await setQuotationReviewCreatorsOnBehalfAction({
        quotationId: detail.id,
        creatorIds,
        state: "accepted",
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      router.refresh();
    });
  }

  const handleDisplayCurrencyChange = useCallback(
    (currency: string) => {
      const next = currency.toUpperCase();
      setForeignDisplay(next === "FOREIGN");
      if (next === "FOREIGN") return;
      setDisplayCurrency(next);
      startCurrencyTransition(async () => {
        const [rateRes, saveRes] = await Promise.all([
          resolveCommercialRateToEgp(next),
          updateQuotationHeader({ id: detail.id, currency: next }),
        ]);
        if (rateRes.ok && rateRes.data) {
          setDisplayFxRateToEgp(rateRes.data.rate);
        }
        if (!saveRes.ok) {
          toast.error(saveRes.message ?? "Failed to update currency.");
          setDisplayCurrency((detail.currency || "EGP").toUpperCase());
          return;
        }
        router.refresh();
      });
    },
    [detail.id, detail.currency, router]
  );

  const allVisibleSelected =
    sortedFilteredItems.length > 0 &&
    sortedFilteredItems.every((item) => selectedIds.has(item.id));
  const selectionIndeterminate =
    sortedFilteredItems.some((item) => selectedIds.has(item.id)) &&
    !allVisibleSelected;

  const updateDraft = useCallback((id: string, patch: Partial<QuotationRowDraft>) => {
    setDrafts((prev) => {
      const current = prev[id];
      if (!current) return prev;
      return { ...prev, [id]: { ...current, ...patch } };
    });
  }, []);

  // Non-EGP lines stuck at identity FX (1) never resolved — refresh from md_exchange_rates.
  useEffect(() => {
    if (manualSave.hasUnsavedChanges) return;
    let cancelled = false;
    const stale = detail.items.filter((item) => {
      const currency = (item.cost_currency || "EGP").toUpperCase();
      const fx = item.fx_rate_to_egp ?? 1;
      return needsQuotationSystemFx(currency, fx);
    });
    if (stale.length === 0) return;

    void (async () => {
      const rateByCurrency = new Map<string, number>();
      let refreshed = 0;
      for (const item of stale) {
        if (cancelled) return;
        const currency = (item.cost_currency || "EGP").toUpperCase();
        let rate = rateByCurrency.get(currency);
        if (rate == null) {
          const res = await resolveCommercialRateToEgp(currency, detail.issue_date);
          if (!res.ok || !res.data || !(res.data.rate > 0)) continue;
          rate = res.data.rate;
          rateByCurrency.set(currency, rate);
        }
        const draft = draftFromQuotationItem(item);
        const next = { ...draft, costCurrency: currency, fxRateToEgp: rate };
        updateDraft(item.id, next);
        manualSave.registerLinePending(
          item.id,
          draftToLinePending(next, item.deliverables)
        );
        refreshed += 1;
      }
      if (!cancelled && refreshed > 0) {
        toast.message("FX rates refreshed from master data — Save to apply.");
      }
    })();

    return () => {
      cancelled = true;
    };
    // Only re-run when the quotation document / line FX snapshots change.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: avoid loops on draft edits
  }, [detail.id, detail.issue_date, detail.items, manualSave.hasUnsavedChanges, updateDraft]);

  const mergeDrafts = useCallback((next: Record<string, QuotationRowDraft>) => {
    setDrafts((prev) => {
      const merged = { ...prev };
      for (const [id, draft] of Object.entries(next)) {
        merged[id] = draft;
      }
      return merged;
    });
  }, []);

  const refreshQuotationLines = useCallback(() => {
    router.refresh();
  }, [router]);

  const handleCreatorsAdded = useCallback(
    (result?: QuotationCreatorsAddedResult) => {
      const nextId = result?.itemIds?.[0];
      if (nextId) setFocusNewItemId(nextId);
      router.refresh();
    },
    [router]
  );

  useEffect(() => {
    if (!focusNewItemId) return;
    if (!detail.items.some((item) => item.id === focusNewItemId)) return;

    const frame = requestAnimationFrame(() => {
      document
        .querySelector(`[data-quotation-item-id="${focusNewItemId}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    const timeout = window.setTimeout(() => setFocusNewItemId(null), 8000);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [focusNewItemId, detail.items]);

  const { openCreatorFromItem, detailSheet } = useQuotationCreatorDetailSheet({
    quotationId: detail.id,
    workspaceReference: detail.serial_number ?? undefined,
    canAdd: detail.canManage,
    onCreatorPlatformsChanged: refreshQuotationLines,
  });

  async function compareSelectedCreators() {
    const selected = detail.items.filter(item => selectedIds.has(item.id));
    if (selected.length > MAX_CREATOR_COMPARE) { toast.error(`Compare up to ${MAX_CREATOR_COMPARE} creators at a time.`); return; }
    try {
      const loaded = await Promise.all(selected.map((item) => fetchQuotationItemCreatorDetail(item)));
      if (loaded.some(creator => !creator)) { toast.error("Could not load all selected creators. Please try again."); return; }
      const unique = [...new Map(loaded.filter(creator => creator !== null).map(creator => [creator.unified_id, creator])).values()];
      if (unique.length < 2) { toast.error("Select at least two different creators to compare."); return; }
      stashCompareQueue(unique);
      router.push("/discovery/compare");
    } catch { toast.error("Could not prepare comparison. Please try again."); }
  }

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  useEffect(() => {
    if (selectedIds.size === 0) setCalculatorOpen(false);
  }, [selectedIds]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    setCalculatorOpen(false);
  }, []);

  const selectedLinesForCalc = useMemo((): QuotationCalcLineInput[] => {
    return visibleItems
      .filter((item) => selectedIds.has(item.id))
      .map((item) => {
        const draft = resolveQuotationRowDraft(item, drafts[item.id]);
        const computed = computeQuotationRowComputed(draft);
        return {
          id: item.id,
          name: item.creator_name?.trim() || "Unknown",
          handle: item.handle,
          optionNumber: item.option_number ?? 1,
          baseCost: computed.costEgp,
          clientNow: computed.revenueEgp,
          agencyFeeNow: computed.afValueEgp,
          agencyFeePct: computed.afPct,
        };
      });
  }, [visibleItems, selectedIds, drafts]);

  const selectionMoney = useMemo(() => {
    return selectedLinesForCalc.reduce(
      (acc, line) => {
        acc.baseCost += line.baseCost;
        acc.clientCost += line.clientNow;
        acc.agencyFees += line.agencyFeeNow ?? 0;
        return acc;
      },
      { baseCost: 0, clientCost: 0, agencyFees: 0 }
    );
  }, [selectedLinesForCalc]);

  const applyCalculator = useCallback(
    (updates: Array<{ id: string; newClient: number }>) => {
      startBulkTransition(() => {
        for (const update of updates) {
          const item = detail.items.find((row) => row.id === update.id);
          if (!item) continue;
          const draft = resolveQuotationRowDraft(item, drafts[update.id]);
          const fx = draft.fxRateToEgp > 0 ? draft.fxRateToEgp : 1;
          const revenueInEntry = update.newClient / fx;
          updateDraft(update.id, {
            mode: "cost_revenue",
            revenue: revenueInEntry,
          });
        }
        setCalculatorOpen(false);
        toast.success(
          `Applied pricing to ${updates.length} line${updates.length === 1 ? "" : "s"}. Save to persist.`
        );
      });
    },
    [detail.items, drafts, updateDraft]
  );

  const toggleSelectAllVisible = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        sortedFilteredItems.forEach((item) => next.delete(item.id));
      } else {
        sortedFilteredItems.forEach((item) => next.add(item.id));
      }
      return next;
    });
  }, [allVisibleSelected, sortedFilteredItems]);

  const setSelectAllVisible = useCallback(
    (checked: boolean) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (checked) sortedFilteredItems.forEach((item) => next.add(item.id));
        else sortedFilteredItems.forEach((item) => next.delete(item.id));
        return next;
      });
    },
    [sortedFilteredItems]
  );

  const handleCreateQuotationOption = useCallback(() => {
    if (manualSave.hasUnsavedChanges) { toast.error("Save your quotation changes first."); return; }
    startBulkTransition(async () => {
      const result = await createQuotationOption({ quotation_id: detail.id, item_ids: [...selectedIds] });
      if (!result.ok || !result.data) { toast.error(result.message); return; }
      toast.success(result.message);
      router.push(`/discovery/quotations/${result.data.id}`);
    });
  }, [detail.id, selectedIds, router, manualSave.hasUnsavedChanges]);

  const handleDuplicateSelected = useCallback(() => {
    if (manualSave.hasUnsavedChanges) { toast.error("Save your quotation changes first."); return; }
    startBulkTransition(async () => {
      const res = await duplicateQuotationItems({
        quotation_id: detail.id,
        item_ids: [...selectedIds],
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message ?? "New options created.");
      setSelectedIds(new Set());
      router.refresh();
    });
  }, [detail.id, selectedIds, router, manualSave.hasUnsavedChanges]);

  const handleRemoveSelected = useCallback(async () => {
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;
    const ok = await confirmDelete(
      `Remove ${count} selected creator${count === 1 ? "" : "s"} from this quotation? This cannot be undone.`,
      "Remove selected creators?"
    );
    if (!ok) return;

    const removingIds = [...selectedIds];
    setOptimisticRemovedIds((prev) => {
      const next = new Set(prev);
      removingIds.forEach((id) => next.add(id));
      return next;
    });
    setSelectedIds(new Set());

    startBulkTransition(async () => {
      for (const id of removingIds) {
        const res = await removeQuotationItem({
          item_id: id,
          quotation_id: detail.id,
        });
        if (!res.ok) {
          toast.error(res.message);
          setOptimisticRemovedIds((prev) => {
            const next = new Set(prev);
            removingIds.forEach((removedId) => next.delete(removedId));
            return next;
          });
          return;
        }
      }
      toast.success("Selected creators removed.");
      router.refresh();
    });
  }, [confirmDelete, detail.id, selectedIds, router]);

  const [previewSelectionOpen, setPreviewSelectionOpen] = useState(false);

  const openPreview = useCallback(() => {
    setPreviewSelectionOpen(true);
  }, []);

  const basePreviewCreatorOptions = useMemo(
    () => buildQuotationCreatorOptions(detail.items),
    [detail.items]
  );
  const [previewCreatorOptions, setPreviewCreatorOptions] = useState(
    basePreviewCreatorOptions
  );
  const [previewPlatformsLoading, setPreviewPlatformsLoading] = useState(false);

  useEffect(() => {
    setPreviewCreatorOptions(basePreviewCreatorOptions);
  }, [basePreviewCreatorOptions]);

  useEffect(() => {
    if (!previewSelectionOpen) {
      setPreviewPlatformsLoading(false);
      return;
    }
    let cancelled = false;
    setPreviewPlatformsLoading(true);
    void enrichQuotationCreatorOptionsWithLinkedPlatforms(
      detail.items,
      basePreviewCreatorOptions
    ).then((enriched) => {
      if (cancelled) return;
      setPreviewCreatorOptions(enriched);
      setPreviewPlatformsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [previewSelectionOpen, detail.items, basePreviewCreatorOptions]);

  const summarizePreviewSelection = useCallback(
    (itemIds: string[]) =>
      summarizeQuotationSelection(detail.items, itemIds, displayCurrency, { showOriginalCurrency: foreignDisplay || Boolean(detail.showOriginalCurrency), displayFxRateToEgp, directRates }),
    [detail.items, displayCurrency, foreignDisplay, detail.showOriginalCurrency, displayFxRateToEgp, directRates]
  );

  const handlePreviewSelectionConfirm = useCallback(
    (selection: { listView?: boolean; itemIds: string[]; platforms?: string[] | null; proposalOptions?: ProposalOption[] }) => {
      setSelectedIds(new Set(selection.itemIds));
      const params = new URLSearchParams();
      appendQuotationTemplateParam(params, exportTemplate);
      appendProposalOptions(params, selection.proposalOptions);
      if (selection.listView) params.set("listView", "1");
      appendQuotationExportRevision(params, detail.updated_at);
      if (selection.itemIds.length) params.set("items", selection.itemIds.join(","));
      if (selection.platforms?.length) {
        params.set("platforms", selection.platforms.join(","));
      }
      const query = params.toString();
      // Keep the current [id] segment so the preview opens in this workspace's slot.
      const workspacePath = pathname?.match(/^\/discovery\/quotations\/[^/]+\/?$/)
        ? pathname.replace(/\/$/, "")
        : null;
      const href = workspacePath
        ? `${workspacePath}/preview${query ? `?${query}` : ""}`
        : quotationPreviewPath(detail.id, detail.serial_number, query || undefined);
      openDocumentPreview(href);
    },
    [detail.id, detail.serial_number, detail.updated_at, exportTemplate, pathname]
  );

  useQuotationWorkspaceShortcuts({
    canManage: detail.canManage,
    hasSelection: selectedIds.size > 0,
    hasVisibleItems: filteredItems.length > 0,
    onAddCreator: () => setAddCreatorsOpen(true),
    onFocusSearch: () => undefined,
    onToggleCalcMode: () => undefined,
    onSelectAllVisible: toggleSelectAllVisible,
    onClearSelection: () => setSelectedIds(new Set()),
    onDuplicateSelected: handleDuplicateSelected,
    onRemoveSelected: handleRemoveSelected,
    onPreview: openPreview,
  });

  if (!directRates) return rateError ? <div role="status" className="p-6 text-sm">Could not load quotation exchange rates. <button onClick={() => { setRateError(false); setRateAttempt(value => value + 1); }}>Retry</button></div> : <ThinkwayRouteLoading className="q-route-loading" />;

  return (
    <QuotationDirectRatesContext.Provider value={directRates}><div ref={stickyHeadersRef} data-discovery-workspace-scroll data-shortcut-save-scope="quotation" dir={language === "ar" ? "rtl" : "ltr"} lang={language} className="tq-redesign quotation-editor-rd4 discovery-suite ds flex h-full min-h-0 w-full min-w-0 flex-1 flex-col overflow-y-auto overscroll-y-contain bg-[var(--tw-bg,#fafbfc)] pb-16">
      <QuotationSetupWizard detail={detail} options={formOptions} />
      <div className="media-quotation-navigation"><MediaRecordNavigator kind="quotations" currentId={detail.id}/></div>
      <div className="q-frozen-summary">
      <QuotationWorkspaceHeader
        displayCurrency={displayCurrency}
        displayFxRateToEgp={displayFxRateToEgp}
        foreignDisplay={foreignDisplay}
        detail={detail}
        promoteOptions={promoteOptions}
        hasUnsavedChanges={manualSave.hasUnsavedChanges}
        savePending={manualSave.savePending}
        onDiscard={() => { void manualSave.discardAll(); }}
        onSave={() => {
          void manualSave.saveAll().then((ok) => {
            if (ok) toast.success("Quotation saved.");
          });
        }}
        exportTemplate={exportTemplate}
        onExportTemplateChange={setExportTemplate}
        selectedItemIds={[...selectedIds]}
        onSelectedItemIdsChange={(itemIds) => setSelectedIds(new Set(itemIds))}
        clientReview={clientReview}
        lineCount={visibleItems.length}
        creatorCount={uniqueCreatorCount}
        showGpConflict={hasQuotationGpConflict(totals)}
        onOpenCommercial={() => setCommercialWorkspaceOpen(true)}
        metricsSlot={
          <QuotationCommercialMetricsBand
            projected={computeQuotationDisplayTotals(totalsDraftList, displayCurrency, displayFxRateToEgp, directRates)}
            savedProjectedClientCost={computeQuotationDisplayTotals(Object.values(draftsFromItems(detail.items)), displayCurrency, displayFxRateToEgp, directRates).clientCost}
            embedded
            totalCostEgp={totals.totalCostEgp}
            totalRevenueEgp={totals.totalClientCostEgp}
            totalCommercialGpEgp={totals.totalGpValueEgp}
            totalAgencyFeeEgp={totals.totalAfValueEgp}
            totalGpValueEgp={totals.headerGpValueEgp}
            totalGpPct={totals.headerGpPct}
            totalPmPct={totals.headerPmPct}
            gpTargetPct={detail.gp_target_pct}
            creatorCount={uniqueCreatorCount}
            lineCount={visibleItems.length}
            version={detail.version}
            validDaysRemaining={detail.valid_days_remaining}
            displayCurrency={displayCurrency}
            displayFxRateToEgp={displayFxRateToEgp}
            foreignDisplay={foreignDisplay}
            originalTotals={originalTotals}
            onDisplayCurrencyChange={
              detail.canManage ? handleDisplayCurrencyChange : undefined
            }
            currencyDisabled={currencyPending || !detail.canManage}
            hasDraftEdits={pendingItemIds.size > 0}
            savedClientCostEgp={savedTotals.totalClientCostEgp}
            onOpenCommercialWorkspace={
              detail.canManage ? () => setCommercialWorkspaceOpen(true) : undefined
            }
          />
        }
      />



      </div>
      <section
        className={cn("q-wrap q-main qx q-redesign-body", discoverySelectionFlyoutContentClass(selectedIds.size > 0))}
      >
      <nav className="q-section-links qx-sec-nav" aria-label="Quotation sections">
        {[["quotation-creators", "Creators & services"], ["commercial", "Commercial"], ["quotation-document", "Document"], ["quotation-client", "Client & brand"], ["quotation-notes", "Notes"], ["quotation-review", "Client review"], ["quotation-terms", "Terms"]].map(([id, label]) => (
          <button key={id} type="button" aria-current={activeSection === id} onClick={() => { if (id === "commercial") { setCommercialWorkspaceOpen(true); return; } setActiveSection(id); document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "instant" }); }}><QuotationText>{label}</QuotationText></button>
        ))}
      </nav>
      <div id="quotation-creators" className="q-section-target">
      {visibleItems.length === 0 ? (
        <>
        {detail.canManage && detail.status !== "approved" && detail.status !== "archived" && !detail.is_archived && <OtherServiceButton scope="quotation" documentId={detail.id} currency={displayCurrency} onAdded={refreshQuotationLines} />}
        <EmptyState
          quotationId={detail.id}
          canManage={detail.canManage}
          onAdded={handleCreatorsAdded}
          addCreatorsOpen={addCreatorsOpen}
          onAddCreatorsOpenChange={setAddCreatorsOpen}
        />
        </>
      ) : (
        <div className="discovery-suite ds q-lines-container">
          <div className="tw-c">
            <div className="tw-ch q-lines__h">
              <input ref={creatorSearchRef} type="search" aria-label="Search quotation creators"
                placeholder="Search creators…"
                className="h-9 w-56 max-w-full rounded-md border border-border bg-background px-3 text-sm"
                value={creatorSearch} onChange={event => setCreatorSearch(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    setCreatorSearch("");
                  }
                }} />
              <span className="tw-ct" aria-live="polite">
                Creators · {creatorSearch.trim() ? `${countUniqueQuotationCreators(filteredItems)} of ${uniqueCreatorCount}` : uniqueCreatorCount} · Others · {visibleItems.filter(isOtherService).length} · {visibleItems.length} <QuotationText>lines</QuotationText></span>
              <span className="tw-cs">
                <QuotationText>Each service has its own price. Clients can choose one or more lines per creator.</QuotationText></span>
              <span className="tw-sp" />
              {detail.canManage && detail.status !== "approved" && detail.status !== "archived" && !detail.is_archived && uniqueCreatorCount > 0 ? <QuotationCreatorOrderDialog quotationId={detail.id} items={visibleItems} savedOrder={creatorOrder} savedPhotos={detail.templateCreatorPhotos} onSaved={order => { setCreatorOrder(order); setTableSort(null); }} /> : null}
              <QuotationRateCardToolbarButton />
              {detail.canManage && detail.status !== "approved" && detail.status !== "archived" && !detail.is_archived && <OtherServiceButton scope="quotation" documentId={detail.id} currency={displayCurrency} onAdded={refreshQuotationLines} />}
              {detail.shortlist_id && <Link className="tw-b sm" href={`/discovery/shortlists/${detail.shortlist_id}`}><QuotationText>Open shortlist</QuotationText></Link>}
              <div className="q-lines__actions">
                {detail.canManage && selectedIds.size > 0 && detail.status !== "approved" && !detail.is_archived ? <QuotationFavoriteButtons itemIds={sortedFilteredItems.filter(item => selectedIds.has(item.id) && !isOtherService(item)).map(item => item.id)} /> : null}
                {detail.canManage ? (
                  <AddCreatorsToQuotationButton
                    quotationId={detail.id}
                    onAdded={handleCreatorsAdded}
                    label="+ Add creator"
                    open={addCreatorsOpen}
                    onOpenChange={setAddCreatorsOpen}
                    triggerClassName="tw-b sm pri"
                  />
                ) : null}
                <QuotationCommercialEntry
                  showTrigger={false}
                  quotationId={detail.id}
                  items={detail.items}
                  drafts={drafts}
                  onDraftChange={updateDraft}
                  onDraftsMerge={mergeDrafts}
                  canManage={detail.canManage}
                  triggerClassName="tw-b sm q-commercial-trigger"
                  displayCurrency={displayCurrency}
                  displayFxRateToEgp={displayFxRateToEgp}
                  issueDate={detail.issue_date}
                  open={commercialWorkspaceOpen}
                  onOpenChange={setCommercialWorkspaceOpen}
                />
              </div>
            </div>
            <div className="creators-list">
              {connectionDelayed ? <p role="status" className="px-4 py-2 text-xs text-muted-foreground">Enrichment updates delayed. Reconnecting…</p> : null}
              <PlatformErrorBoundary
                surface="generic"
                title="Creators grid failed to render"
                description="Metrics above are still valid. Retry or reload."
              >
                <QuotationLinesGrid
                  showOriginalCurrency={Boolean(detail.showOriginalCurrency)}
                  hideCostAndFees={Boolean(detail.hideCostAndFees)}
                  displayCurrency={foreignDisplay ? "FOREIGN" : displayCurrency}
                  displayFxRateToEgp={displayFxRateToEgp}
                  quotationId={detail.id}
                  items={sortedFilteredItems}
                  drafts={drafts}
                  selectedIds={selectedIds}
                  allSelected={allVisibleSelected}
                  indeterminate={selectionIndeterminate}
                  onToggleSelect={id => { toggleSelect(id); creatorSearchRef.current?.focus({ preventScroll: true }); }}
                  onToggleSelectAll={checked => { setSelectAllVisible(checked); creatorSearchRef.current?.focus({ preventScroll: true }); }}
                  onDraftChange={updateDraft}
                  onRemoved={() => router.refresh()}
                  onLineChanged={refreshQuotationLines}
                  onOpenCreator={openCreatorFromItem}
                  uniqueCreatorCount={uniqueCreatorCount}
                  foreignTotalsLabel={foreignDisplay ? originalTotals.map(row => `${row.currency} ${row.totalClientCost.toLocaleString("en-US", { maximumFractionDigits: 2 })}`).join(" · ") : undefined}
                  totalClientCostEgp={totals.totalClientCostEgp}
                  financialFooter={<div className="qx-foot"><div><u>Lines</u><b>{visibleItems.length}</b></div>{(foreignDisplay ? originalTotals.map(row => { const value = computeQuotationDisplayTotals(totalsDraftList.filter(draft => (draft.costCurrency || "EGP") === row.currency), row.currency, 1, directRates); return { currency: row.currency, before: value.revenue, af: value.af, total: row.totalClientCost }; }) : [(() => { const value = computeQuotationDisplayTotals(totalsDraftList, displayCurrency, displayFxRateToEgp, directRates); return { currency: displayCurrency, before: value.revenue, af: value.af, total: value.clientCost }; })()]).map(value => <div className="q-footer-currency" key={value.currency}><div><u>Client cost before fees</u><b>{value.currency} {value.before.toLocaleString("en-US", { maximumFractionDigits: 2 })}</b></div><div><u>Agency fees</u><b>{value.currency} {value.af.toLocaleString("en-US", { maximumFractionDigits: 2 })}</b></div><div><u>Total investment</u><b>{value.currency} {value.total.toLocaleString("en-US", { maximumFractionDigits: 2 })}</b></div></div>)}<span className="sp" /><span className="q-help">Totals match the header band.</span></div>}
                  canManage={detail.canManage}
                />
              </PlatformErrorBoundary>
            </div>
          </div>
        </div>
      )}

      </div>
      <QuotationDocumentSummary detail={detail} />
      <QuotationClientSummary detail={detail} options={promoteOptions} />
      <section id="quotation-notes" className="card q-notes-section q-section-target">
          <div className="card__h">
            <div className="subh"><QuotationText>Quotation notes</QuotationText></div>
            <div className="subp"><QuotationText>Internal &amp; client-facing.</QuotationText></div>
          </div>
          <div className="card__b"><HeaderNotes detail={detail} /></div>
      </section>

      <section id="quotation-review" className="card q-section-target"><div className="card__h"><h2>Client review &amp; selection</h2><p>Client selection, document lifecycle and per-line save status are separate.</p></div><div className="card__b">
      {clientReview ? (
        <QuotationClientReviewPanel
          detail={detail}
          review={clientReview}
          items={visibleItems}
          filter={clientSelectionFilter}
          onFilter={setClientSelectionFilter}
          canManage={detail.canManage}
          quotationApproved={detail.status === "approved"}
          onSelectApproved={() => selectByClientState("accepted")}
          onSelectUnderReview={() => selectByClientState("in_review")}
          onAcceptOnBehalf={acceptUnderReviewOnBehalf}
          onMoveApprovedToCampaign={() => {
            if (approvedItemIds.length === 0) {
              toast.error("No client-selected creators to move.");
              return;
            }
            if (detail.status !== "approved") {
              toast.error("Approve this quotation first, then move the client-selected creators to the campaign.");
              return;
            }
            setConvertSelectedIds(approvedItemIds);
            setConvertApprovedOpen(true);
          }}
          pending={bulkPending}
        />
      ) : null}
{!clientReview && <p className="q-help">No client review has been created for this quotation. Use Client link to set one up.</p>}
</div></section>
      <section id="quotation-terms" className="card q-section-target">
        <div className="sec-head card__h">
          <div>
            <h2><QuotationText>Terms &amp; conditions</QuotationText></h2>
            <p><QuotationText>Applies to this quotation unless amended in writing.</QuotationText></p>
          </div>
        </div>
        <div className="card__b"><QuotationTermsAccordion termsText={detail.terms} /></div>
      </section>
      </section>

      <QuotationSelectionBar
        onCompare={() => void compareSelectedCreators()}
        selectedCount={selectedIds.size}
        totalCount={visibleItems.length}
        baseCost={selectionMoney.baseCost}
        clientCost={selectionMoney.clientCost}
        agencyFees={selectionMoney.agencyFees}
        calculatorOpen={calculatorOpen}
        busy={bulkPending}
        onClear={clearSelection}
        onToggleCalculator={() => setCalculatorOpen((open) => !open)}
        onDuplicate={handleCreateQuotationOption}
        onDelete={() => void handleRemoveSelected()}
        onMoveToCampaign={detail.canManage ? () => {
          if (manualSave.hasUnsavedChanges) { toast.error("Save your quotation changes first."); return; }
          if (detail.status !== "approved") { toast.error("Approve this quotation version before moving creators to a campaign."); return; }
          setConvertSelectedIds([...selectedIds]);
          setConvertApprovedOpen(true);
        } : undefined}
        onAddToCampaign={detail.canManage ? () => {
          if (manualSave.hasUnsavedChanges) { toast.error("Save your quotation changes first."); return; }
          if (detail.status !== "approved") { toast.error("Approve this quotation version before adding its creator to a campaign."); return; }
          if (selectedIds.size > 0) setAppendCreatorIds([...selectedIds]);
        } : undefined}
      />
      <QuotationPricingCalculatorPanel
        open={calculatorOpen && selectedIds.size > 0}
        lines={selectedLinesForCalc}
        busy={bulkPending}
        onClose={() => setCalculatorOpen(false)}
        onApply={applyCalculator}
      />
      {detailSheet}
      <DocumentCreatorSelectionDialog
        allowListView={["creator-list", "creator-list-additions", "creator-list-package"].includes(exportTemplate)}
        open={previewSelectionOpen}
        onOpenChange={setPreviewSelectionOpen}
        creators={previewCreatorOptions}
        workspaceItemIds={[...selectedIds]}
        onWorkspaceSelectionChange={(itemIds) => setSelectedIds(new Set(itemIds))}
        summarizeSelection={summarizePreviewSelection}
        quotationTotalSource={{items: detail.items, currency: detail.currency || "EGP", issueDate: detail.issue_date}}
        proposalStorageKey={exportTemplate !== "creator-list-cost" && isQuotationListTemplate(exportTemplate) ? detail.id : undefined}
        title="Select creators for quotation"
        confirmLabel="Open preview"
        confirmDisabled={previewPlatformsLoading}
        onConfirm={handlePreviewSelectionConfirm}
      />
      <ConvertQuotationDialog
        detail={detail}
        open={convertApprovedOpen}
        onOpenChange={setConvertApprovedOpen}
        itemIds={convertSelectedIds}
      />
      {appendCreatorIds.length > 0 && <AppendQuotationCreatorDialog quotationId={detail.id} itemIds={appendCreatorIds} linkedCampaignId={detail.campaign_header_id} onClose={() => setAppendCreatorIds([])} />}
    </div></QuotationDirectRatesContext.Provider>
  );
}

function EmptyState({
  quotationId,
  canManage,
  onAdded,
  addCreatorsOpen,
  onAddCreatorsOpenChange,
}: {
  quotationId: string;
  canManage: boolean;
  onAdded: (result?: QuotationCreatorsAddedResult) => void;
  addCreatorsOpen: boolean;
  onAddCreatorsOpenChange: (open: boolean) => void;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-8 py-10 text-center">
      <div className="flex size-10 items-center justify-center rounded-[10px] border border-border bg-muted/50">
        <UserPlusIcon className="size-[18px] text-muted-foreground" strokeWidth={1.5} />
      </div>
      <p className="text-[13px] font-semibold text-foreground">No creators yet</p>
      <p className="max-w-[320px] text-[11px] leading-relaxed text-muted-foreground">
        {canManage
          ? "Add creators from a shortlist, Discovery selection, campaign, or manual entry."
          : "This quotation is locked in its current status."}
      </p>
      {canManage ? (
        <div className="mt-2">
          <AddCreatorsToQuotationButton
            quotationId={quotationId}
            onAdded={onAdded}
            open={addCreatorsOpen}
            onOpenChange={onAddCreatorsOpenChange}
            triggerClassName="inline-flex h-[34px] items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-sm"
          />
        </div>
      ) : null}
    </div>
  );
}

function HeaderNotes({ detail }: { detail: QuotationDetail }) {
  const { registerMetaPending, saveStatus, hasUnsavedChanges, undoRevision, getMetaPending } = useQuotationManualSave();
  const [notes, setNotes] = useState(detail.notes ?? "");

  useEffect(() => {
    const pending = getMetaPending();
    setNotes(pending?.notes !== undefined ? pending.notes ?? "" : detail.notes ?? "");
  }, [detail.id, detail.notes, undoRevision, getMetaPending]);

  return (
    <div>
      {hasUnsavedChanges ? (
        <div className="mb-2 text-right text-[10px] font-semibold text-amber-600">
          {saveStatus === "saving" ? "Saving…" : saveStatus === "error" ? "Save failed" : "Unsaved"}
        </div>
      ) : null}
      <Textarea
        id="quotation-notes-input"
        aria-label="Quotation notes"
        readOnly={!detail.canManage}
        rows={3}
        className="notes-ta"
        value={notes}
        onChange={(e) => {
          setNotes(e.target.value);
          registerMetaPending({ notes: e.target.value || null });
        }}
        placeholder="Internal or client-facing notes for this quotation…"
      />
    </div>
  );
}

export function QuotationWorkspace(props: Parameters<typeof QuotationWorkspaceBody>[0]) {
  return <WorkspaceUndoProvider key={props.detail.id}><QuotationWorkspaceBody {...props} /></WorkspaceUndoProvider>;
}
