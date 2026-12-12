import { creatorCardV2 } from "@/lib/creators/creator-card-v2";
import { ShortlistRecommendationButton } from "./shortlist-recommendation-button";
import { hasUgcCategory } from "@/lib/creators/ugc-category";

import { formatDocumentNumberForDisplay } from "@/lib/documents/format-document-number";

import { useMemo, useState } from "react";
import type { UnifiedCreatorResult } from "@/lib/creators/types";
import {
  DiscoverySuiteCell,
  DiscoverySuiteGrid,
  DiscoverySuiteRow,
} from "@/features/discovery/components/design-system/discovery-suite-grid";
import { DiscoverySuiteCreatorCell } from "@/features/discovery/components/design-system/discovery-suite-creator-cell";
import {
  DiscoveryCreatorFeedThumbs,

} from "@/features/discovery/components/discovery-creator-platform-stats";
import { buildDiscoveryCreatorViewModel } from "@/features/discovery/view-models/discovery-creator-view-model";
import { RefreshMetricsProgressCircle } from "@/features/discovery/enrichment/components/refresh-metrics-progress-circle";
import {
  isEnrichmentInProgress,
  resolveCreatorEnrichmentStatus,
} from "@/features/discovery/enrichment/status";
import { useRefreshMetricsProgressCircle } from "@/features/discovery/enrichment/use-refresh-metrics-progress-circle";
import { cn } from "@/lib/utils";
import { ArrowDownIcon, ArrowUpIcon, Link2Icon, Loader2Icon, UsersIcon } from "lucide-react";

import { SHORTLIST_ITEM_STATUS_LABELS, SHORTLIST_QUOTED_COLUMN_LABEL } from "../constants";
import {
  isGroupPartiallyOrFullySelected,
  resolveGroupCheckboxState,
} from "../bulk-selection-policy";
import {
  applyShortlistHeaderSort,
  sortShortlistCreators,
  type ShortlistCreatorSortField,
  type ShortlistCreatorSortState,
} from "../shortlist-creator-sort";
import type { ShortlistCreatorItem } from "../types";
import {
  buildShortlistDisplayBlocks,
  type ShortlistDisplayBlock,
} from "../shortlist-collapse-groups";
import {
  shortlistCreatorSyncBorderClass,
} from "./shortlist-creator-meta-columns";
import { ShortlistPlatformStats } from "./shortlist-platform-stats";
import Link from "next/link";
import { quotationDetailPath } from "@/features/quotations/constants";
import { QUOTATION_STATUS_LABELS } from "@/features/quotations/constants";
import { CreatorPlatformTiers } from "@/components/creator/creator-platform-tiers";

type ShortlistRowItem = Pick<
  ShortlistCreatorItem,
  "item_id" | "item_status" | "creator" | "quotation_refs" | "recommendationRank"
>;

type Props = {
  items: ShortlistCreatorItem[];
  selectedIds: Set<string>;
  selectable: boolean;
  allSelected: boolean;
  indeterminate: boolean;
  onToggleSelect: (itemId: string) => void;
  onToggleSelectGroup?: (itemIds: string[]) => void;
  onToggleSelectAll: () => void;
  onOpenCreator?: (creator: UnifiedCreatorResult) => void;
  shortlistId: string;
  canRecommend: boolean;
};

function SortableMetaLabel({
  label,
  field,
  sort,
  onSortChange,
}: {
  label: string;
  field: ShortlistCreatorSortField;
  sort: ShortlistCreatorSortState | null;
  onSortChange: (next: ShortlistCreatorSortState) => void;
}) {
  const isActive = sort?.field === field;

  return (
    <button
      type="button"
      onClick={() => onSortChange(applyShortlistHeaderSort(sort, field))}
      aria-label={`${label}: ${isActive ? (sort.direction === "asc" ? "ascending" : "descending") : "not sorted"}. Change sort`}
      className={cn(
        "inline-flex min-w-0 items-center gap-0.5 text-left transition-colors hover:text-[#41495a]",
        isActive && "text-[#41495a]"
      )}
    >
      <span className="truncate">{label}</span>
      {isActive ? (
        sort.direction === "asc" ? (
          <ArrowUpIcon className="size-3 shrink-0" aria-hidden />
        ) : (
          <ArrowDownIcon className="size-3 shrink-0" aria-hidden />
        )
      ) : null}
    </button>
  );
}

function statusPillClass(itemStatus: ShortlistRowItem["item_status"]): string {
  switch (itemStatus) {
    case "approved":
      return "q-p q-p--ok";
    case "under_review":
      return "q-p q-p--wrn";
    case "rejected":
    case "cancelled":
      return "q-p q-p--bad";
    default:
      return "q-p";
  }
}

function ShortlistCreatorGridRow({
  item,
  index,
  selected,
  selectable,
  onToggleSelect,
  onOpenCreator,
  shortlistId,
  canRecommend,
}: {
  item: ShortlistRowItem;
  index: number;
  selected: boolean;
  selectable: boolean;
  onToggleSelect: () => void;
  onOpenCreator?: (creator: UnifiedCreatorResult) => void;
  shortlistId: string;
  canRecommend: boolean;
}) {
  const [categoriesExpanded, setCategoriesExpanded] = useState(false);
  const creator = item.creator;
  const stopBubble = (event: { stopPropagation: () => void }) =>
    event.stopPropagation();

  const enrichmentStatus = resolveCreatorEnrichmentStatus(creator?.enrichment_status);
  const enriching = isEnrichmentInProgress(enrichmentStatus);
  const refreshProgress = useRefreshMetricsProgressCircle({
    enrichmentStatus,
  });

  if (!creator) {
    return (
      <DiscoverySuiteRow selected={selected} className={cn(creatorCardV2 && "cc2-row", shortlistCreatorSyncBorderClass("never"))}>
        <DiscoverySuiteCell>
          {selectable ? (
            <input
              type="checkbox"
              className="tw-ck"
              checked={selected}
              onChange={onToggleSelect}
              aria-label="Select unknown creator"
            />
          ) : null}
        </DiscoverySuiteCell>
        <DiscoverySuiteCell>
          <DiscoverySuiteCreatorCell
            name="Unknown creator"
            handleLabel="Profile not resolved"
            index={index}
          />
        </DiscoverySuiteCell>
        <DiscoverySuiteCell>
          <span className="tw-miss">—</span>
        </DiscoverySuiteCell>
        <DiscoverySuiteCell>
          <span className="tw-miss">—</span>
        </DiscoverySuiteCell>
        <DiscoverySuiteCell>
          <span className="tw-miss">No metrics</span>
        </DiscoverySuiteCell>
        <DiscoverySuiteCell>
          <div className="tw-thumbs">
            <span className="tw-thumb" aria-hidden />
            <span className="tw-thumb" aria-hidden />
            <span className="tw-thumb" aria-hidden />
          </div>
        </DiscoverySuiteCell>
        <DiscoverySuiteCell>
          <span className={statusPillClass(item.item_status)}>
            <s aria-hidden />{SHORTLIST_ITEM_STATUS_LABELS[item.item_status]}
          </span>
        </DiscoverySuiteCell>
        <DiscoverySuiteCell>
          <div className="sl-q">{item.quotation_refs.length ? item.quotation_refs.map(ref => <div key={ref.quotation_id}><Link href={quotationDetailPath(ref.quotation_id, ref.serial_number)}>{formatDocumentNumberForDisplay(ref.serial_number ?? ref.name)}</Link><span className="sl-quote-status">{QUOTATION_STATUS_LABELS[ref.status]}</span></div>) : <span className="sl-na">—</span>}</div>
        </DiscoverySuiteCell>
      </DiscoverySuiteRow>
    );
  }

  const vm = buildDiscoveryCreatorViewModel(creator);
  const openCreatorDetail = () => onOpenCreator?.(creator);

  return (
    <DiscoverySuiteRow
      selected={selected}
      className={cn(creatorCardV2 && "cc2-row", shortlistCreatorSyncBorderClass(enrichmentStatus), enriching && "wrn")}
    >
      <DiscoverySuiteCell>
        {selectable ? (
          <input
            type="checkbox"
            className="tw-ck"
            checked={selected}
            onChange={onToggleSelect}
            onClick={stopBubble}
            aria-label={`${selected ? "Deselect" : "Select"} ${vm.displayName}`}
          />
        ) : null}
      </DiscoverySuiteCell>

      <DiscoverySuiteCell>
        <DiscoverySuiteCreatorCell
          name={vm.displayName}
          handleLabel={vm.handleLabel}
          index={index}
          avatarUrl={vm.avatarUrl}
          profileUrl={vm.profileUrl}
          countryCodes={vm.countryFlagCodes}
          locationLabel={vm.countryLabel !== "—" ? vm.countryLabel : null}
          onOpen={openCreatorDetail}
          stopPropagation
        >
          <ShortlistRecommendationButton shortlistId={shortlistId} itemId={item.item_id} rank={item.recommendationRank} name={vm.displayName} disabled={!canRecommend} />
          {enriching ? (
            <span role="status" aria-live="polite" className="mt-1 inline-flex items-center gap-1.5 text-xs text-blue-700" onClick={stopBubble}>
              <Loader2Icon aria-hidden="true" className="size-3.5 animate-spin motion-reduce:animate-none" />
              {enrichmentStatus === "queued" ? "Enrichment queued…" : "Enriching creator…"}
            </span>
          ) : refreshProgress ? (
            <span className="mt-1 inline-flex" onClick={stopBubble}>
              <RefreshMetricsProgressCircle progress={refreshProgress} />
            </span>
          ) : null}
        </DiscoverySuiteCreatorCell>
      </DiscoverySuiteCell>

      <DiscoverySuiteCell>
        <CreatorPlatformTiers accounts={creator.platforms.map((account) => ({
          platform: account.platform, handle: account.handle, followers: account.follower_count,
        }))} />
        {hasUgcCategory(creator.categories) ? <span className="mt-1 inline-flex rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800" title="User-generated content creator">UGC</span> : null}
      </DiscoverySuiteCell>

      <DiscoverySuiteCell>
        {vm.categories.length > 0 ? (
          <span className="tw-tags">
            {(categoriesExpanded ? vm.categories : vm.categories.slice(0, 2)).map((cat) => (
              <span key={cat}>{cat}</span>
            ))}
            {vm.categories.length > 2 ? (
              <button type="button" className="sl-cat sl-cat--more" aria-expanded={categoriesExpanded} onClick={() => setCategoriesExpanded(!categoriesExpanded)}>{categoriesExpanded ? "Less" : `+${vm.categories.length - 2}`}</button>
            ) : null}
          </span>
        ) : (
          <span className="tw-miss">—</span>
        )}
      </DiscoverySuiteCell>

      <DiscoverySuiteCell>
        <ShortlistPlatformStats rows={vm.platformStats} />
      </DiscoverySuiteCell>

      <DiscoverySuiteCell>
        <DiscoveryCreatorFeedThumbs publications={vm.feedPublications} maxItems={3} />
      </DiscoverySuiteCell>

      <DiscoverySuiteCell>
        <span className={statusPillClass(item.item_status)}>
          {SHORTLIST_ITEM_STATUS_LABELS[item.item_status]}
        </span>
      </DiscoverySuiteCell>

      <DiscoverySuiteCell>
        <div className="sl-q">{item.quotation_refs.length ? item.quotation_refs.map(ref => <div key={ref.quotation_id}><Link href={quotationDetailPath(ref.quotation_id, ref.serial_number)}>{formatDocumentNumberForDisplay(ref.serial_number ?? ref.name)}</Link><span className="sl-quote-status">{QUOTATION_STATUS_LABELS[ref.status]}</span></div>) : <span className="sl-na">—</span>}</div>
      </DiscoverySuiteCell>
    </DiscoverySuiteRow>
  );
}

function ShortlistDisplayBlockRows({
  block,
  indexById,
  selectedIds,
  selectable,
  onToggleSelect,
  onToggleSelectGroup,
  onOpenCreator,
  shortlistId,
  canRecommend,
}: {
  block: ShortlistDisplayBlock;
  indexById: Map<string, number>;
  selectedIds: Set<string>;
  selectable: boolean;
  onToggleSelect: (itemId: string) => void;
  onToggleSelectGroup?: (itemIds: string[]) => void;
  onOpenCreator?: (creator: UnifiedCreatorResult) => void;
  shortlistId: string;
  canRecommend: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  if (block.kind === "collapse") {
    const memberIds = block.items.map((item) => item.item_id);
    const groupChecked = resolveGroupCheckboxState(memberIds, selectedIds);
    const groupSelected = isGroupPartiallyOrFullySelected(memberIds, selectedIds);

    return (
      <>
        <div className="tw-gp">
          {selectable ? (
            <input
              type="checkbox"
              className="tw-ck mr-2"
              checked={groupChecked === true}
              ref={(el) => {
                if (el) el.indeterminate = groupChecked === "indeterminate";
              }}
              onChange={() => onToggleSelectGroup?.(memberIds)}
              aria-label={`Select group ${block.label}`}
            />
          ) : null}
          <button type="button" className="sl-grp__btn" aria-expanded={expanded} aria-label={`${expanded ? "Collapse" : "Expand"} ${block.label}`} onClick={() => setExpanded(!expanded)}>{expanded ? "▾" : "▸"}</button>
          {block.label}
          <em>
            {block.items.length} creator{block.items.length === 1 ? "" : "s"}
            {groupSelected ? " · selected" : ""}
          </em>
        </div>
        {expanded && block.items.map((item) => (
          <ShortlistCreatorGridRow
            key={item.item_id}
            item={item}
            index={indexById.get(item.item_id) ?? 0}
            selected={selectedIds.has(item.item_id)}
            selectable={false}
            onToggleSelect={() => onToggleSelect(item.item_id)}
            onOpenCreator={onOpenCreator}
            shortlistId={shortlistId}
            canRecommend={canRecommend}
          />
        ))}
      </>
    );
  }

  const item = block.items[0]!;
  return (
    <ShortlistCreatorGridRow
      item={item}
      index={indexById.get(item.item_id) ?? 0}
      selected={selectedIds.has(item.item_id)}
      selectable={selectable}
      onToggleSelect={() => onToggleSelect(item.item_id)}
      onOpenCreator={onOpenCreator}
            shortlistId={shortlistId}
            canRecommend={canRecommend}
    />
  );
}

export function ShortlistCreatorList({
  items,
  selectedIds,
  selectable,
  allSelected,
  indeterminate,
  onToggleSelect,
  onToggleSelectGroup,
  onToggleSelectAll,
  onOpenCreator,
  shortlistId,
  canRecommend,
}: Props) {
  const [sort, setSort] = useState<ShortlistCreatorSortState | null>(null);
  const sortedItems = useMemo(() => sortShortlistCreators(items, sort), [items, sort]);
  const displayBlocks = useMemo(
    () => buildShortlistDisplayBlocks(sortedItems),
    [sortedItems]
  );
  const indexById = useMemo(() => {
    const map = new Map<string, number>();
    sortedItems.forEach((item, index) => map.set(item.item_id, index));
    return map;
  }, [sortedItems]);

  const header = (
    <>
      <DiscoverySuiteCell>
        {selectable ? (
          <input
            type="checkbox"
            className="tw-ck"
            checked={allSelected}
            ref={(el) => {
              if (el) el.indeterminate = indeterminate;
            }}
            onChange={onToggleSelectAll}
            aria-label="Select all creators"
            disabled={sortedItems.length === 0}
          />
        ) : null}
      </DiscoverySuiteCell>
      <DiscoverySuiteCell>Creator</DiscoverySuiteCell>
      <DiscoverySuiteCell>
        <SortableMetaLabel label="Tier" field="tier" sort={sort} onSortChange={setSort} />
      </DiscoverySuiteCell>
      <DiscoverySuiteCell>Category</DiscoverySuiteCell>
      <DiscoverySuiteCell>Statistics</DiscoverySuiteCell>
      <DiscoverySuiteCell>Content from feed</DiscoverySuiteCell>
      <DiscoverySuiteCell>
        <SortableMetaLabel label="Status" field="status" sort={sort} onSortChange={setSort} />
      </DiscoverySuiteCell>
      <DiscoverySuiteCell>
        <SortableMetaLabel
          label={SHORTLIST_QUOTED_COLUMN_LABEL}
          field="quoted"
          sort={sort}
          onSortChange={setSort}
        />
      </DiscoverySuiteCell>
    </>
  );

  return (
    <div>
      <DiscoverySuiteGrid
        cols="34px minmax(210px,1.5fr) 118px minmax(150px,1.1fr) minmax(250px,1.6fr) 152px 110px 124px"
        minWidth={1180}
        className="sl-table"
        framed={false}
        header={header}
      >
        {displayBlocks.map((block) => (
          <ShortlistDisplayBlockRows
            key={
              block.kind === "collapse"
                ? `collapse-${block.collapseGroupId}`
                : block.items[0]!.item_id
            }
            block={block}
            indexById={indexById}
            selectedIds={selectedIds}
            selectable={selectable}
            onToggleSelect={onToggleSelect}
            onToggleSelectGroup={onToggleSelectGroup}
            onOpenCreator={onOpenCreator}
            shortlistId={shortlistId}
            canRecommend={canRecommend}
          />
        ))}
      </DiscoverySuiteGrid>
      <p className="tw-note">
        Click a creator name to open the full profile — investment score, audience,
        publications, confidence and similar creators.
      </p>
    </div>
  );
}

export function ShortlistCreatorEmptyState({
  editable,
  onAddCreators,
  onPasteLinks,
}: {
  editable: boolean;
  onAddCreators: () => void;
  onPasteLinks?: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-7 text-center">
      <div className="flex size-10 items-center justify-center rounded-[10px] border border-border bg-muted/50">
        <UsersIcon className="size-[18px] text-muted-foreground" strokeWidth={1.5} />
      </div>
      <p className="text-[13px] font-semibold text-foreground">No creators yet</p>
      <p className="max-w-[280px] text-[11px] leading-relaxed text-muted-foreground">
        {editable
          ? "Search creators or paste a list of profile links to build this shortlist."
          : "This shortlist is locked in its current status."}
      </p>
      {editable ? (
        <div className="mt-1 flex items-center gap-2">
          <button
            type="button"
            onClick={onAddCreators}
            className="inline-flex h-[34px] items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-sm"
          >
            Add creators
          </button>
          {onPasteLinks ? (
            <button
              type="button"
              onClick={onPasteLinks}
              className="inline-flex h-[34px] items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-semibold text-foreground shadow-sm"
            >
              <Link2Icon className="size-3.5" />
              Paste links
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
