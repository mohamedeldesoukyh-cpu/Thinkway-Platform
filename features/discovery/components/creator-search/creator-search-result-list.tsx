"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import { Loader2Icon, RotateCwIcon, SearchXIcon } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef } from "react";

import { Button } from "@/components/ui/button";
import {
  DiscoveryEmptyState,
  DiscoveryLoadingState,
} from "@/features/discovery/components/design-system";
import type { UnifiedCreatorResult } from "@/lib/creators/types";
import { resolveCreatorCheckboxState } from "@/features/creators/picker/creator-selection-hooks";
import { AddMissingCreatorEmptyState } from "@/features/discovery/components/add-missing-creator-dialog";
import type { CreatorEnrichmentStatus } from "@/features/discovery/enrichment/status";

import { CreatorSearchExactEmptyState } from "./creator-search-exact-empty-state";
import {
  CreatorSearchRecommendedSection,
  type CreatorSearchRecommendation,
} from "./creator-search-recommended-section";
import {
  CreatorSearchSuiteHeader,
  CreatorSearchSuiteRow,
  SEARCH_MIN_W,
  searchColsStyle,
  relevanceColsStyle,
} from "./creator-search-suite-row";
import {
  CreatorSearchHybridSectionHeader,
  type CreatorSearchHybridListItem,
} from "./creator-search-hybrid-sections";
import type { CreatorSearchIntentMode } from "./creator-search-intent-engine";
import {
  CreatorSearchToolbarControls,
  type CreatorSearchToolbarControlsProps,
} from "./creator-search-top-bar";
import type { CreatorSearchSortState } from "./creator-search-types";
import { resolveDiscoveryLoadMoreRoot } from "./creator-search-load-more-root";
import { DiscoveryWelcome } from "./discovery-welcome";

const ROW_ESTIMATE = 92;
const SECTION_ESTIMATE = 52;

type Props = {
  welcome?: boolean;
  onOpenBrief: () => void;
  completeness?: import("@/lib/discovery/normal-search").SearchCompleteness;
  relevanceLabel?: "Relevance" | "Match";
  showRelevance?: boolean;
  creators: UnifiedCreatorResult[];
  hybridListItems?: CreatorSearchHybridListItem[];
  searchMode?: CreatorSearchIntentMode;
  sort?: CreatorSearchSortState;
  onSortChange?: (sort: CreatorSearchSortState) => void;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  total: number;
  selectedIds: Set<string>;
  shortlistedIds: Set<string>;
  onToggleSelect: (creator: UnifiedCreatorResult) => void;
  onToggleSelectAll: () => void;
  onOpenCreator: (creator: UnifiedCreatorResult) => void;
  onToggleShortlist: (creator: UnifiedCreatorResult) => void;
  onRejectCreator: (creator: UnifiedCreatorResult) => void;
  onRefreshMetrics?: (
    creator: UnifiedCreatorResult,
    platformAccountId?: string | null
  ) => void;
  onStopRefresh?: (creator: UnifiedCreatorResult) => void;
  onStopAllRefresh?: () => void;
  inFlightCount?: number;
  onRetry: () => void;
  onLoadMore: () => void;
  platformFilter?: string[];
  showAddMissingCreator?: boolean;
  onOpenAddMissingCreator?: () => void;
  exactCreatorEmptyState?: boolean;
  searchQuery?: string;
  canSimplifyExactQuery?: boolean;
  onSearchWithFewerWords?: () => void;
  onMissingCreatorAdded?: (creator: UnifiedCreatorResult) => void;
  onMissingCreatorEnrichmentStatusChange?: (
    unifiedId: string,
    status: CreatorEnrichmentStatus
  ) => void;
  onMissingCreatorUpdated?: (creator: UnifiedCreatorResult) => void;
  onCreatorDeleted?: (creator: UnifiedCreatorResult) => void;
  apifySourceUnifiedIds?: Set<string>;
  workerOfflineHint?: boolean;
  showCampaignRelevance?: boolean;
  showExactMatchesZeroHeader?: boolean;
  recommendations?: CreatorSearchRecommendation[];
  loadingRecommendations?: boolean;
  toolbar: CreatorSearchToolbarControlsProps;
};

type VirtualRowProps = {
  relevanceLabel?: "Relevance" | "Match";
  showRelevance?: boolean;
  creator: UnifiedCreatorResult;
  selected: boolean;
  index: number;
  addedToShortlist: boolean;
  platformFilter?: string[];
  isApifyAcquired?: boolean;
  workerOfflineHint?: boolean;
  onToggleSelect: (creator: UnifiedCreatorResult) => void;
  onOpenCreator: (creator: UnifiedCreatorResult) => void;
  onToggleShortlist: (creator: UnifiedCreatorResult) => void;
  onRejectCreator: (creator: UnifiedCreatorResult) => void;
};

const CreatorSearchVirtualRow = memo(function CreatorSearchVirtualRow({
  creator,
  showRelevance,
  relevanceLabel = "Relevance",
  selected,
  index,
  addedToShortlist,
  platformFilter,
  isApifyAcquired,
  workerOfflineHint,
  onToggleSelect,
  onOpenCreator,
  onToggleShortlist,
  onRejectCreator,
}: VirtualRowProps) {
  const handleOpenCreator = useCallback(
    () => onOpenCreator(creator),
    [onOpenCreator, creator]
  );
  const handleToggleSelect = useCallback(
    () => onToggleSelect(creator),
    [onToggleSelect, creator]
  );
  const handleToggleShortlist = useCallback(
    () => onToggleShortlist(creator),
    [onToggleShortlist, creator]
  );
  const handleReject = useCallback(
    () => onRejectCreator(creator),
    [onRejectCreator, creator]
  );

  return (
    <CreatorSearchSuiteRow
      creator={creator}
      showRelevance={showRelevance}
      relevanceLabel={relevanceLabel}
      selected={selected}
      index={index}
      addedToShortlist={addedToShortlist}
      platformFilter={platformFilter}
      isApifyAcquired={isApifyAcquired}
      workerOfflineHint={workerOfflineHint}
      onToggleSelect={handleToggleSelect}
      onOpenCreator={handleOpenCreator}
      onToggleShortlist={handleToggleShortlist}
      onReject={handleReject}
    />
  );
});

export function CreatorSearchResultList({
  welcome = false,
  onOpenBrief,
  completeness,
  showRelevance,
  relevanceLabel = "Relevance",
  creators,
  hybridListItems,
  searchMode = "discovery",
  sort,
  loading,
  loadingMore,
  hasMore,
  error,
  total,
  selectedIds,
  shortlistedIds,
  onToggleSelectAll,
  onOpenCreator,
  onToggleShortlist,
  onRejectCreator,
  onStopAllRefresh,
  inFlightCount = 0,
  onRetry,
  onLoadMore,
  platformFilter,
  showAddMissingCreator = false,
  onOpenAddMissingCreator,
  exactCreatorEmptyState = false,
  searchQuery = "",
  canSimplifyExactQuery = false,
  onSearchWithFewerWords,
  onMissingCreatorAdded,
  onMissingCreatorEnrichmentStatusChange,
  onMissingCreatorUpdated,
  toolbar,
  apifySourceUnifiedIds,
  workerOfflineHint,
  showExactMatchesZeroHeader = false,
  recommendations = [],
  loadingRecommendations = false,
  onToggleSelect,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const headerToolbar = <CreatorSearchToolbarControls {...toolbar} />;

  const listItems = useMemo<CreatorSearchHybridListItem[]>(() => {
    if (hybridListItems && hybridListItems.length > 0) return hybridListItems;
    return creators.map((creator, index) => ({
      kind: "creator" as const,
      id: creator.unified_id,
      creator,
      rank: index + 1,
    }));
  }, [creators, hybridListItems]);

  const visibleCreatorIds = useMemo(
    () =>
      listItems
        .filter((item): item is Extract<CreatorSearchHybridListItem, { kind: "creator" }> => item.kind === "creator")
        .map((item) => item.creator.unified_id),
    [listItems]
  );

  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const loadMoreLockedRef = useRef(false);

  const virtualizer = useVirtualizer({
    count: listItems.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) =>
      listItems[index]?.kind === "section" ? SECTION_ESTIMATE : ROW_ESTIMATE,
    overscan: 8,
    getItemKey: (index) => listItems[index]?.id ?? index,
  });

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
    virtualizer.scrollToIndex(0);
    virtualizer.measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset layout when sort identity changes
  }, [searchQuery, sort?.field, sort?.direction, platformFilter]);

  const allSelected = useMemo(
    () => resolveCreatorCheckboxState(visibleCreatorIds, selectedIds),
    [visibleCreatorIds, selectedIds]
  );

  const hasCreators = visibleCreatorIds.length > 0;

  useEffect(() => {
    if (!loadingMore) {
      loadMoreLockedRef.current = false;
    }
  }, [loadingMore]);

  useEffect(() => {
    const listScroll = scrollRef.current;
    const sentinel = loadMoreSentinelRef.current;
    if (!listScroll || !sentinel || error || !hasMore || !hasCreators) return;

    const tryLoadMore = () => {
      if (!hasMore || loading || loadingMore || loadMoreLockedRef.current) return;
      loadMoreLockedRef.current = true;
      onLoadMore();
    };

    // Prefer the list scroller; when flex height breaks and the app shell scrolls
    // instead, bind IO + scroll to that ancestor so load-more still fires.
    const root = resolveDiscoveryLoadMoreRoot(listScroll);
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        tryLoadMore();
      },
      { root, rootMargin: "240px 0px", threshold: 0 }
    );
    observer.observe(sentinel);

    const scrollTarget: Element | Window = root ?? window;
    const onScroll = () => {
      const rootEl = root;
      if (rootEl instanceof HTMLElement) {
        const remaining =
          rootEl.scrollHeight - rootEl.scrollTop - rootEl.clientHeight;
        if (remaining <= 240) tryLoadMore();
        return;
      }
      const doc = document.documentElement;
      const remaining = doc.scrollHeight - window.scrollY - window.innerHeight;
      if (remaining <= 240) tryLoadMore();
    };
    scrollTarget.addEventListener("scroll", onScroll, { passive: true });
    // First paint: short pages must page forward without waiting for a scroll.
    // Skip while a load-more is already in flight (cache paint grows the list and
    // would otherwise re-enter tryLoadMore before network settles).
    if (!loadingMore) onScroll();

    return () => {
      observer.disconnect();
      scrollTarget.removeEventListener("scroll", onScroll);
    };
  }, [error, hasCreators, hasMore, loading, loadingMore, onLoadMore, creators.length]);
  const totalLabel = visibleCreatorIds.length.toLocaleString();
  const exactMatchesCountLabel = showExactMatchesZeroHeader
    ? `Exact Matches — ${visibleCreatorIds.length.toLocaleString()} creator${visibleCreatorIds.length === 1 ? "" : "s"}`
    : undefined;

  return (
    <div className="discovery-suite ds discovery-search-exact-root flex min-h-0 flex-1 flex-col">
      <div className="tw-c mb-0 shrink-0 rounded-b-none">
        <div className="tw-ch" style={welcome ? { display: "none" } : undefined}>
          <span className="tw-ct">Creators · {totalLabel}</span>
          <span className="tw-cs">
            {visibleCreatorIds.length} loaded · click a name for the full profile
          </span>
          <span className="tw-sp" />
        </div>
        {headerToolbar ? <div ref={toolbarRef} className="cc-search-tools">{headerToolbar}</div> : null}
        {inFlightCount > 0 && onStopAllRefresh ? (
          <div className="flex justify-end pb-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="h-7 shrink-0 rounded-full text-xs"
              onClick={onStopAllRefresh}
            >
              Stop all refresh ({inFlightCount})
            </Button>
          </div>
        ) : null}
      </div>

      {welcome ? <div className="flex min-h-0 flex-1 flex-col overflow-auto"><DiscoveryWelcome onOpenBrief={onOpenBrief} onStartExploring={() => {
        const input = toolbarRef.current?.querySelector<HTMLInputElement>('input[aria-label="Search creators"]');
        if (!input) return;
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        input.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
        input.focus({ preventScroll: true });
        if (!reduced) input.animate([{ boxShadow: "0 0 0 6px #1f5bf033" }, { boxShadow: "0 0 0 6px #1f5bf033", offset: .8 }, { boxShadow: "none" }], { duration: 1400 });
      }}/></div> : <div
        ref={scrollRef}
        data-discovery-scroll
        className="discovery-search-exact-scroll min-h-0 flex-1 overflow-auto"
      >
        <div className="sticky top-0 z-10" style={{ minWidth: SEARCH_MIN_W + (showRelevance ? 140 : 0), ...(showRelevance ? relevanceColsStyle : searchColsStyle) }}>
          <CreatorSearchSuiteHeader
            showRelevance={showRelevance}
            relevanceLabel={relevanceLabel}
            total={visibleCreatorIds.length}
            allSelected={allSelected}
            hasCreators={hasCreators}
            onToggleSelectAll={onToggleSelectAll}
            countLabel={exactMatchesCountLabel ?? `${totalLabel} creators`}
          />
        </div>
        {completeness?.status === "incomplete" && <div role="status" className="p-6 text-sm">Search incomplete: the {completeness.reason === "time_budget" ? "time" : "work"} limit was reached after checking {completeness.examined.toLocaleString()} candidates. At least {completeness.matched.toLocaleString()} qualify. {hasCreators ? "Showing qualified results; more results may be available." : "Narrow the search or retry to load this page."}</div>}
        {completeness?.status === "incomplete" && !hasCreators ? null : error && !hasCreators ? (
          <DiscoveryEmptyState
            title="Search failed"
            description={error}
            icon={SearchXIcon}
            className="[&>div:first-child]:bg-destructive/10 [&>div:first-child]:text-destructive"
          >
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => onRetry()}>
              <RotateCwIcon className="size-3.5" />
              Try again
            </Button>
            <AddMissingCreatorEmptyState
              visible={Boolean(onOpenAddMissingCreator) || showAddMissingCreator}
              className="mt-1"
              onOpen={onOpenAddMissingCreator}
              onSuccess={onMissingCreatorAdded}
              onEnrichmentStatusChange={onMissingCreatorEnrichmentStatusChange}
              onCreatorUpdated={onMissingCreatorUpdated}
            />
          </DiscoveryEmptyState>
        ) : loading && !hasCreators ? (
          <DiscoveryLoadingState
            message="Loading creators"
            className="min-h-[min(100%,420px)]"
          />
        ) : !hasCreators ? (
          <>
            {exactCreatorEmptyState ? (
              <CreatorSearchExactEmptyState
                query={searchQuery}
                canSimplifyQuery={canSimplifyExactQuery}
                onSearchWithFewerWords={() => onSearchWithFewerWords?.()}
                onMissingCreatorAdded={onMissingCreatorAdded}
                onMissingCreatorEnrichmentStatusChange={onMissingCreatorEnrichmentStatusChange}
                onMissingCreatorUpdated={onMissingCreatorUpdated}
                onOpenAddMissingCreator={onOpenAddMissingCreator}
              />
            ) : (
              <DiscoveryEmptyState
                title={
                  showAddMissingCreator
                    ? "No creators match your search"
                    : showExactMatchesZeroHeader
                      ? "No exact matches"
                      : "No creators match your filters"
                }
                description={
                  showAddMissingCreator
                    ? "Try a different spelling or handle, or add the creator by profile link."
                    : showExactMatchesZeroHeader
                      ? "Your filters are still applied. Review recommended creators below for the closest matches."
                      : "Try widening the follower range, removing a category, or clearing some filters."
                }
                icon={SearchXIcon}
              >
                <AddMissingCreatorEmptyState
                  visible={Boolean(onOpenAddMissingCreator) || showAddMissingCreator}
                  className="mt-1"
                  onOpen={onOpenAddMissingCreator}
                  onSuccess={onMissingCreatorAdded}
                  onEnrichmentStatusChange={onMissingCreatorEnrichmentStatusChange}
                  onCreatorUpdated={onMissingCreatorUpdated}
                />
              </DiscoveryEmptyState>
            )}
            {showExactMatchesZeroHeader ? (
              <CreatorSearchRecommendedSection
                recommendations={recommendations}
                loading={loadingRecommendations}
                platformFilter={platformFilter}
                selectedIds={selectedIds}
                shortlistedIds={shortlistedIds}
                onToggleSelect={onToggleSelect}
                onOpenCreator={onOpenCreator}
                onToggleShortlist={onToggleShortlist}
                onRejectCreator={onRejectCreator}
              />
            ) : null}
          </>
        ) : (
          <>
            {searchMode === "hybrid" && hasCreators ? (
              <p className="pb-2 text-[11px] text-muted-foreground">Hybrid match</p>
            ) : null}
            {/*
              Virtualizer fallback: absolute rows cannot share one CSS Grid parent.
              Wrapper sets --cols once; every .tw-g row reads the same custom property.
            */}
            <div
              className="relative w-full"
              style={{
                height: virtualizer.getTotalSize(),
                minWidth: SEARCH_MIN_W + (showRelevance ? 140 : 0),
                ...(showRelevance ? relevanceColsStyle : searchColsStyle),
              }}
            >
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const item = listItems[virtualRow.index];
                if (!item) return null;

                if (item.kind === "section") {
                  return (
                    <div
                      key={item.id}
                      data-index={virtualRow.index}
                      ref={virtualizer.measureElement}
                      className="absolute top-0 left-0 w-full"
                      style={{ transform: `translateY(${virtualRow.start}px)` }}
                    >
                      <CreatorSearchHybridSectionHeader
                        title={item.title}
                        subtitle={item.subtitle}
                      />
                    </div>
                  );
                }

                return (
                  <div
                    key={item.id}
                    data-index={virtualRow.index}
                    ref={virtualizer.measureElement}
                    className="absolute top-0 left-0 w-full"
                    style={{ transform: `translateY(${virtualRow.start}px)` }}
                  >
                    <CreatorSearchVirtualRow
                      showRelevance={showRelevance}
                      relevanceLabel={relevanceLabel}
                      creator={item.creator}
                      selected={selectedIds.has(item.creator.unified_id)}
                      index={virtualRow.index}
                      addedToShortlist={shortlistedIds.has(item.creator.unified_id)}
                      platformFilter={platformFilter}
                      isApifyAcquired={apifySourceUnifiedIds?.has(item.creator.unified_id)}
                      workerOfflineHint={workerOfflineHint}
                      onToggleSelect={onToggleSelect}
                      onOpenCreator={onOpenCreator}
                      onToggleShortlist={onToggleShortlist}
                      onRejectCreator={onRejectCreator}
                    />
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Fixed-height footer avoids viewport jumps when the spinner appears/disappears. */}
        {!error && hasCreators ? (
          <div className="flex h-16 flex-col justify-end" aria-hidden={!loadingMore}>
            <div ref={loadMoreSentinelRef} className="h-4 w-full shrink-0" />
            <div className="flex h-12 items-center justify-center">
              {loadingMore ? (
                <Loader2Icon className="size-4 animate-spin text-muted-foreground" />
              ) : !hasMore ? (
                <p className="text-center text-[10px] text-muted-foreground">End of results</p>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>}
    </div>
  );
}
