"use client";
import { useVendorIoProfileRefresh } from './use-vendor-io-profile-refresh';
import { formatDocumentNumberForDisplay } from "@/lib/documents/format-document-number";

import { isActiveVendorIo } from "@/lib/io/active-vendor-io";
import { vendorIoEmailReadiness } from "@/lib/io/vendor-io-email-readiness";
import { ChevronDownIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import styles from "./vendor-io-register.module.css";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  OperationalConfigurableTable,
  type OperationalConfigurableColumnDef,
  getOperationalTableColumnMetas,
} from "@/components/tables/operational-configurable-table";
import { useOperationalTableDataContextOptional } from "@/components/tables/operational-table-data-context";
import { OperationalTableSuiteProvider } from "@/components/tables/operational-table-suite-provider";
import { OperationalTableControlsSlot } from "@/components/tables/operational-data-table";
import { OperationalTableSection } from "@/components/ui/operational-table-section";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { CampaignOperationalSectionHeader } from "@/features/campaigns/components/campaign-operational-section-header";
import { formatOperationalAmount } from "@/features/campaigns/components/assignment-hierarchy/operational-amount";
import { VendorIoDetailSheet } from "@/features/io/components/vendor-io-detail-sheet";
import { VendorIoHeaderSend } from "@/features/io/components/vendor-io-header-send";
import { VendorIoInfluencerCell } from "@/features/io/components/vendor-io-influencer-cell";
import { VendorIoRowContextMenu } from "@/features/io/components/vendor-io-row-context-menu";
import {
  VendorIoSelectionFlyout,
  vendorIoFloatingBarContentClass,
} from "@/features/io/components/vendor-io-selection-flyout";
import { VendorIoDeliveryBadge } from "@/features/io/components/vendor-io-delivery-badge";
import { VendorIoRowActions } from "@/features/io/components/vendor-io-row-actions";
import { VendorIoSpecialPaymentTermsCell } from "@/features/io/components/vendor-io-special-payment-terms-cell";
import { VendorIoCampaignTermsEditor } from "./vendor-io-campaign-terms-editor";
import { VendorIoPublishingCell, VendorIoPaymentDateCell } from "./vendor-io-publishing-cell";
import { VendorIoStatusPill } from "@/features/io/components/vendor-io-status-pill";
import type { VendorIoRow } from "@/features/io/types";
import {
  AuroraEmptyState,
  CampaignWorkspaceFrame,
} from "@/features/campaigns/components/aurora/campaign-workspace-frame";
import { OPERATIONAL_TABLE_IDS } from "@/lib/tables/operational-table-ids";
import { cn } from "@/lib/utils";
import { CREATOR_BANK_SAVED } from "@/features/creator-payments/bank-sync";
import { useCampaignVendorIosRefresh } from "@/features/campaigns/hooks/campaign-operational-refresh";

const SELECT_COLUMN_ID = "select";

type Props = {
  campaignId: string;
  rows: VendorIoRow[];
  /** Deep-link from Decision Center (?io=). */
  initialSelectedId?: string | null;
};

type VendorIoSelectionHandlers = {
  selectedIds: Set<string>;
  visibleIds: string[];
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: (ids: string[]) => void;
};

function formatSentApproved(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function buildVendorIoSelectColumn(
  handlers: VendorIoSelectionHandlers
): OperationalConfigurableColumnDef<VendorIoRow> {
  const { selectedIds, visibleIds, onToggleSelect, onToggleSelectAll } = handlers;
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
  const someVisibleSelected = visibleIds.some((id) => selectedIds.has(id));

  return {
    id: SELECT_COLUMN_ID,
    label: "Select",
    locked: true,
    colWidth: "40px",
    headerClassName: "w-10 px-2",
    cellClassName: "w-10 px-2",
    renderHeader: () => (
      <div className="flex items-center justify-center" onClick={(event) => event.stopPropagation()}>
        <Checkbox
          checked={allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false}
          onCheckedChange={() => onToggleSelectAll(visibleIds)}
          aria-label="Select all visible vendor IOs"
        />
      </div>
    ),
    renderCell: (row) => (
      <div className="flex items-center justify-center" onClick={(event) => event.stopPropagation()}>
        <Checkbox
          checked={selectedIds.has(row.id)}
          onCheckedChange={() => onToggleSelect(row.id)}
          aria-label={`Select ${row.document_number ?? row.influencer_name ?? "vendor IO"}`}
        />
      </div>
    ),
  };
}

function buildCampaignVendorIoColumns(
  onViewDetail: (ioId: string) => void,
  referenceView = false
): OperationalConfigurableColumnDef<VendorIoRow>[] {
  const columns: OperationalConfigurableColumnDef<VendorIoRow>[] = [
    {
      id: "io_number",
      label: "IO #",
      colWidth: "10%",
      cellClassName: "truncate",
      renderCell: (row) => (
        <button
          type="button"
          className="thinkway-campaign-link-btn max-w-full truncate"
          onClick={() => onViewDetail(row.id)}
          title={`View ${row.document_number ?? "vendor IO"} details`}
        >
          {formatDocumentNumberForDisplay(row.document_number ?? "—")}
        </button>
      ),
    },
    {
      id: "assignment",
      label: "Assignment",
      defaultVisible: false,
      colWidth: "9%",
      cellClassName: "truncate",
      renderCell: (row) => (
        <span className="thinkway-campaign-link block max-w-full cursor-default truncate">
          {formatDocumentNumberForDisplay(row.assignment_document_number ?? "—")}
        </span>
      ),
    },
    {
      id: "influencer",
      label: "Creator",
      colWidth: "16%",
      cellClassName: "min-w-0",
      renderCell: (row) => (
        <VendorIoInfluencerCell
          creatorId={row.influencer_id}
          name={row.influencer_name}
          avatarUrl={row.creator_avatar_url}
        />
      ),
    },
    {
      id: "amount",
      label: "Amount",
      colWidth: "8%",
      headerClassName: "text-right",
      cellClassName: "text-right tabular-nums",
      renderCell: (row) => (
        <span className="thinkway-campaign-num">{row.currency_code} {formatOperationalAmount(row.amount)}</span>
      ),
    },
    {
      id: "status",
      label: "Status",
      colWidth: "12%",
      renderCell: (row) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <VendorIoStatusPill row={row} showReason />
          <VendorIoDeliveryBadge
            deliveryMethod={row.delivery_method}
            deliveryStatus={row.delivery_status}
          />
        </div>
      ),
    },
    {
      id: "publishing_date",
      label: "Publishing date",
      colWidth: "150px",
      cellClassName: "align-middle",
      renderCell: (row) => <VendorIoPublishingCell row={row} />,
    },
    {
      id: "payment_date",
      label: "Payment date",
      colWidth: "150px",
      cellClassName: "align-middle",
      renderCell: (row) => <VendorIoPaymentDateCell row={row} />,
    },
    {
      id: "current_payment_terms",
      label: "Payment terms",
      colWidth: "12%",
      cellClassName: "whitespace-normal break-words align-top",
      renderCell: (row) => <VendorIoCampaignTermsEditor row={row} />,
    },
    {
      id: "usage_rights",
      label: "Usage rights",
      colWidth: "12%",
      cellClassName: "whitespace-normal break-words align-top",
      renderCell: (row) => <VendorIoCampaignTermsEditor row={row} field="usage" />,
    },
    {
      id: "boosting",
      label: "Boosting",
      colWidth: "12%",
      cellClassName: "whitespace-normal break-words align-top",
      renderCell: (row) => <VendorIoCampaignTermsEditor row={row} field="boosting" />,
    },
    {
      id: "compliance_country",
      label: "Compliance country",
      colWidth: "10%",
      cellClassName: "whitespace-normal break-words align-top",
      renderCell: (row) => <VendorIoCampaignTermsEditor row={row} field="country" />,
    },
    {
      id: "special_payment_terms",
      label: "Special terms",
      defaultVisible: false,
      colWidth: "14%",
      cellClassName: "whitespace-normal break-words align-top",
      renderCell: (row) => <VendorIoSpecialPaymentTermsCell row={row} />,
    },
    {
      id: "sent",
      label: "Sent",
      defaultVisible: false,
      colWidth: "8%",
      cellClassName: "truncate",
      renderCell: (row) => (
        <span className={cn("truncate", !row.sent_at && "thinkway-campaign-c-gray")}>
          {formatSentApproved(row.sent_at)}
        </span>
      ),
    },
    {
      id: "approved",
      label: "Approved",
      colWidth: "8%",
      cellClassName: "truncate",
      renderCell: (row) => (
        <span className={cn("truncate", !row.approved_at && "thinkway-campaign-c-gray")}>
          {formatSentApproved(row.approved_at)}
        </span>
      ),
    },
    {
      id: "actions",
      label: "Actions",
      locked: true,
      colWidth: "12%",
      headerClassName: "text-right",
      cellClassName: "text-right align-middle",
      renderCell: (row) => (
        <VendorIoRowActions row={row} onViewDetail={onViewDetail} compact={referenceView} />
      ),
    },
  ];
  if (!referenceView) {
    const fullWidths: Record<string, string> = { io_number: "140px", influencer: "260px", actions: "320px", current_payment_terms: "220px", usage_rights: "220px", boosting: "220px", special_payment_terms: "220px" };
    return columns.map(column => ({ ...column, colWidth: fullWidths[column.id] ?? "180px" }));
  }
  const widths: Record<string, string> = {
    io_number: "134px", influencer: "220px", amount: "128px", status: "112px",
    publishing_date: "130px", payment_date: "130px", actions: "320px",
  };
  const primaryIds = Object.keys(widths);
  return [
    ...primaryIds.map(id => columns.find(column => column.id === id)!),
    ...columns.filter(column => !primaryIds.includes(column.id)),
  ].map(column => ({
    ...column,
    defaultVisible: primaryIds.includes(column.id),
    colWidth: widths[column.id] ?? "180px",
    cellClassName: cn(column.cellClassName, "wr-vio-reference-cell"),
  }));
}

const CAMPAIGN_VENDOR_IO_BASE_COLUMNS = buildCampaignVendorIoColumns(() => {});

const CAMPAIGN_VENDOR_IO_TABLE_COLUMNS: OperationalConfigurableColumnDef<VendorIoRow>[] = [
  buildVendorIoSelectColumn({
    selectedIds: new Set(),
    visibleIds: [],
    onToggleSelect: () => {},
    onToggleSelectAll: () => {},
  }),
  ...CAMPAIGN_VENDOR_IO_BASE_COLUMNS,
];

export const CAMPAIGN_VENDOR_IO_TABLE_COLUMN_METAS = getOperationalTableColumnMetas(
  CAMPAIGN_VENDOR_IO_TABLE_COLUMNS
);

type VendorIoTableBodyProps = {
  referenceView: boolean;
  campaignId: string;
  sorted: VendorIoRow[];
  selectedIds: Set<string>;
  selectedRows: VendorIoRow[];
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: (ids: string[]) => void;
  onSelectAll: (ids: string[]) => void;
  onClearSelection: () => void;
  onRetainIds: (ids: string[]) => void;
  setDetailIoId: (ioId: string) => void;
};

function VendorIoTableBody({
  referenceView,
  campaignId,
  sorted,
  selectedIds,
  selectedRows,
  onToggleSelect,
  onToggleSelectAll,
  onSelectAll,
  onClearSelection,
  onRetainIds,
  setDetailIoId,
}: VendorIoTableBodyProps) {
  const dataContext = useOperationalTableDataContextOptional<VendorIoRow>();
  const visibleRows = dataContext?.processedRows ?? sorted;
  const visibleIds = useMemo(() => visibleRows.map((row) => row.id), [visibleRows]);

  const onSelectAllVisible = useCallback(() => {
    onSelectAll(visibleIds);
  }, [onSelectAll, visibleIds]);

  const columns = useMemo(
    () => [
      buildVendorIoSelectColumn({
        selectedIds,
        visibleIds,
        onToggleSelect,
        onToggleSelectAll,
      }),
      ...buildCampaignVendorIoColumns(setDetailIoId, referenceView),
    ],
    [selectedIds, visibleIds, onToggleSelect, onToggleSelectAll, setDetailIoId, referenceView]
  );

  if (sorted.length === 0) {
    return (
      <AuroraEmptyState
        title="No Vendor IO documents yet."
        description="Generate Vendor IOs from assignments. Sending before client approval carries commercial risk."
      />
    );
  }

  return (
    <>
      <OperationalConfigurableTable
        columns={columns}
        rows={sorted}
        rowKey={(row) => row.id}
        rowClassName={(row) => cn(selectedIds.has(row.id) && "bg-primary/5")}
        wrapRow={(row, rowElement) => (
          <VendorIoRowContextMenu row={row}>{rowElement}</VendorIoRowContextMenu>
        )}
      />
      <VendorIoSelectionFlyout
        campaignId={campaignId}
        selectedRows={selectedRows}
        selectableCount={visibleIds.length}
        onSelectAll={onSelectAllVisible}
        onClearSelection={onClearSelection}
        onRetainIds={onRetainIds}
        onOpenDetail={setDetailIoId}
      />
    </>
  );
}

function selectionStorageKey(campaignId: string) {
  return `thinkway:vendor-io-selection:${campaignId}`;
}

function readStoredSelection(campaignId: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.sessionStorage.getItem(selectionStorageKey(campaignId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === "string"));
  } catch {
    return new Set();
  }
}

export function VendorIoTab({ campaignId, rows, initialSelectedId = null }: Props) {
  useVendorIoProfileRefresh(rows);
  const reloadVendorIos = useCampaignVendorIosRefresh();
  useEffect(() => {
    const refresh = () => { void reloadVendorIos?.().catch(() => {}); };
    window.addEventListener(CREATOR_BANK_SAVED, refresh);
    return () => window.removeEventListener(CREATOR_BANK_SAVED, refresh);
  }, [reloadVendorIos]);
  const [referenceView, setReferenceView] = useState(true);
  const [detailIoId, setDetailIoId] = useState<string | null>(
    () => initialSelectedId
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => readStoredSelection(campaignId)
  );

  const sorted = useMemo(
    () => [...rows].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    [rows]
  );

  useEffect(() => {
    if (!initialSelectedId) return;
    if (sorted.some((row) => row.id === initialSelectedId)) {
      setDetailIoId(initialSelectedId);
    }
  }, [initialSelectedId, sorted]);

  // Selection persists across refresh / expand / sort / filter.
  // Only drop IDs that no longer exist in the campaign dataset.
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(sorted.map((row) => row.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [sorted]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(
        selectionStorageKey(campaignId),
        JSON.stringify([...selectedIds])
      );
    } catch {
      /* ignore */
    }
  }, [campaignId, selectedIds]);

  const detailRow = useMemo(
    () => (detailIoId ? (sorted.find((row) => row.id === detailIoId) ?? null) : null),
    [detailIoId, sorted]
  );

  const providerColumns = useMemo(() => referenceView
    ? [CAMPAIGN_VENDOR_IO_TABLE_COLUMNS[0], ...buildCampaignVendorIoColumns(() => {}, true)]
    : CAMPAIGN_VENDOR_IO_TABLE_COLUMNS, [referenceView]);

  const onToggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const onToggleSelectAll = useCallback((ids: string[]) => {
    setSelectedIds((prev) => {
      const allSelected = ids.length > 0 && ids.every((id) => prev.has(id));
      const next = new Set(prev);
      if (allSelected) ids.forEach((id) => next.delete(id));
      else ids.forEach((id) => next.add(id));
      return next;
    });
  }, []);

  const onSelectAll = useCallback((ids: string[]) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });
  }, []);

  const onClearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const onRetainIds = useCallback((ids: string[]) => {
    setSelectedIds(new Set(ids));
  }, []);

  const selectedCount = selectedIds.size;
  const selectedRows = useMemo(
    () => sorted.filter((row) => selectedIds.has(row.id)),
    [sorted, selectedIds]
  );

  const summary = useMemo(() => {
    const activeRows = sorted.filter(isActiveVendorIo);
    const emailSent = activeRows.filter(
      (row) =>
        row.delivery_method === "email" &&
        (row.status === "sent" ||
          row.delivery_status === "sent" ||
          row.delivery_status === "completed")
    ).length;
    const manualDelivery = activeRows.filter((row) => row.delivery_method === "manual").length;
    const approved = activeRows.filter((row) => row.status === "approved").length;
    const outstanding = activeRows.filter((row) => row.status !== "approved").length;
    const sent = activeRows.filter(
      (row) => row.status === "sent" || row.delivery_status === "sent"
    ).length;
    return {
      active: activeRows.length,
      ready: activeRows.filter(row => !row.sent_at && !row.delivered_at && vendorIoEmailReadiness(row).ready).length,
      delivered: activeRows.filter(row => Boolean(row.sent_at || row.delivered_at || row.delivery_method === "manual" || row.status === "sent" || row.status === "approved" || row.delivery_status === "sent" || row.delivery_status === "completed")).length,
      emailSent,
      manualDelivery,
      approved,
      outstanding,
      sent,
    };
  }, [sorted]);

  return (
    <>
      <CampaignWorkspaceFrame
        title="Vendor IO"
        showHeading={false}
        registerLabel={undefined}
        registerCount={sorted.length}
        registerStorageKey={`vendor-io-${campaignId}`}
        forceRegisterOpen={Boolean(initialSelectedId)}
      >
      <section className={styles.summary} aria-label="Vendor IO summary">
        <dl className={styles.summaryValues}>
          {[["Active IOs", summary.active], ["Ready to email", summary.ready], ["Delivered", summary.delivered], ["Approved", summary.approved], ["Outstanding", summary.outstanding]].map(([label, value]) => (
            <div className={styles.summaryItem} key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
        <Popover><PopoverTrigger asChild><button type="button" className={styles.summaryMore}>More counts<ChevronDownIcon size={13} aria-hidden="true" /></button></PopoverTrigger>
          <PopoverContent align="end" style={{ width: 260, padding: 14 }}>
            <p className="mb-3 text-sm font-semibold">Vendor IO counts</p>
            <dl className={styles.summaryDetails}>
              {[["All orders", sorted.length], ["Generated", sorted.filter(row => Boolean(row.document_number)).length], ["Email sent", summary.emailSent], ["Manually delivered", summary.manualDelivery], ["Withdrawal restricted", sorted.filter(row => !row.ungenerate_eligible).length], ["Selected", selectedCount]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
          </PopoverContent>
        </Popover>
      </section>
      <OperationalTableSuiteProvider
        key={referenceView ? "reference" : "full"}
        tableId={referenceView ? `${OPERATIONAL_TABLE_IDS.campaignVendorIos}-reference` : OPERATIONAL_TABLE_IDS.campaignVendorIos}
        columns={providerColumns}
        rows={sorted}
        filterAccessors={{
          io_number: (row) => row.document_number,
          assignment: (row) => row.assignment_document_number,
          influencer: (row) => row.influencer_name,
          amount: (row) => row.amount,
          status: (row) => row.status,
          sent: (row) => row.sent_at,
          approved: (row) => row.approved_at,
        }}
      >
        <div
          className={cn(
            "thinkway-campaign-vendor-io-fill",
            styles.register,
            referenceView && "wr-vio-reference-register",
            vendorIoFloatingBarContentClass(selectedCount > 0)
          )}
        >
          <OperationalTableSection
            wide
            tableOnly
            cardSurface
            leading={
              <CampaignOperationalSectionHeader
                title="Vendor IO register"
                actions={<>
                  {referenceView ? <VendorIoHeaderSend selectedRows={selectedRows} onClearSelection={onClearSelection} onRetainIds={onRetainIds} /> : null}
                  <Button size="sm" variant="outline" onClick={() => setReferenceView(view => !view)}>{referenceView ? "All fields & terms" : "Compact register"}</Button>
                  <OperationalTableControlsSlot contextLabel="Vendor IO" />
                </>}
              />
            }
          >
            <VendorIoTableBody
              referenceView={referenceView}
              campaignId={campaignId}
              sorted={sorted}
              selectedIds={selectedIds}
              selectedRows={selectedRows}
              onToggleSelect={onToggleSelect}
              onToggleSelectAll={onToggleSelectAll}
              onSelectAll={onSelectAll}
              onClearSelection={onClearSelection}
              onRetainIds={onRetainIds}
              setDetailIoId={setDetailIoId}
            />
          </OperationalTableSection>
        </div>
      </OperationalTableSuiteProvider>
      </CampaignWorkspaceFrame>

      <VendorIoDetailSheet
        open={detailIoId != null}
        onOpenChange={(open) => {
          if (!open) setDetailIoId(null);
        }}
        row={detailRow}
        campaignId={campaignId}
      />
    </>
  );
}
