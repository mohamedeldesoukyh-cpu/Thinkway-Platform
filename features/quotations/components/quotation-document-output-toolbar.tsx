"use client";
import { openDocumentPreview } from "@/lib/navigation/preview-navigation";
import { useQuotationDirectRates } from "./quotation-direct-rates-context";
import { appendProposalOptions, type ProposalOption } from "@/features/quotations/export/proposal-options";

import { isQuotationListTemplate } from "@/features/quotations/export/quotation-template";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  DocumentOutputToolbar,
  type DocumentOutputFormatOption,
} from "@/features/discovery/document-output/document-output-toolbar";
import { DocumentCreatorSelectionDialog } from "@/features/discovery/document-preview/document-creator-selection-dialog";
import {
  buildQuotationCreatorOptions,
  enrichQuotationCreatorOptionsWithLinkedPlatforms,
} from "@/features/discovery/document-preview/build-creator-options";
import type { DocumentExportSelection } from "@/features/discovery/document-preview/document-export-selection";
import {
  appendPlatformsQueryParam,
  triggerBrowserDownload,
} from "@/features/discovery/document-preview/document-export-selection";
import { summarizeQuotationSelection } from "@/features/discovery/document-preview/document-selection-summary";
import { buildExportHref } from "@/features/quotations/components/quotation-preview-downloads";
import { quotationPreviewPath } from "@/features/quotations/constants";
import {
  QUOTATION_TEMPLATE_OPTIONS,
  appendQuotationExportRevision,
  appendQuotationTemplateParam,
  type QuotationTemplateVariant,
} from "@/features/quotations/export/quotation-template";
import type { QuotationItemRow } from "@/features/quotations/types";
import { cn } from "@/lib/utils";

const QUOTATION_EXPORT_FORMATS: DocumentOutputFormatOption[] = [
  // Capability list for quotation — CSV omitted (no export API). Shortlist adapter adds it.
  { id: "pdf", label: "PDF", purpose: "Send to a client — fixed layout", kind: "doc" },
  { id: "pptx", label: "PowerPoint", purpose: "Present or edit the deck", kind: "doc" },
  { id: "word", label: "Word", purpose: "Edit the wording before sending", kind: "doc" },
  { id: "excel", label: "Excel", purpose: "Work with the numbers", kind: "sheet" },
  { id: "html", label: "HTML", purpose: "Open in a browser, no download", kind: "web" },
];

type PendingAction =
  | { type: "preview"; template: QuotationTemplateVariant }
  | {
      type: "export";
      format: string;
      template: QuotationTemplateVariant;
    };

type Props = {
  quotationId: string;
  serialNumber?: string | null;
  items: QuotationItemRow[];
  currency?: string | null;
  issueDate?: string | null;
  showOriginalCurrency?: boolean;
  displayFxRateToEgp?: number;
  exportTemplate: QuotationTemplateVariant;
  onExportTemplateChange: (template: QuotationTemplateVariant) => void;
  selectedItemIds?: string[];
  onSelectedItemIdsChange?: (itemIds: string[]) => void;
  exportRevision?: string | null;
  busy?: boolean;
  onClientLink: () => void;
  onSend: () => void;
  clientLinkLabel: string;
  linkDisabled?: boolean;
  sendDisabled?: boolean;
  hideSend?: boolean;
  linkPending?: boolean;
};

function quotationPreviewHref(
  quotationId: string,
  serialNumber: string | null | undefined,
  template: QuotationTemplateVariant,
  options?: {
    exportRevision?: string | null;
    itemIds?: string[];
    listView?: boolean;
    platforms?: string[] | null;
    proposalOptions?: ProposalOption[];
  }
): string {
  const params = new URLSearchParams();
  appendQuotationTemplateParam(params, template);
  appendQuotationExportRevision(params, options?.exportRevision);
  if (options?.itemIds?.length) {
    params.set("items", options.itemIds.join(","));
  }
  if (options?.listView) params.set("listView", "1");
  appendPlatformsQueryParam(params, options?.platforms);
  appendProposalOptions(params, options?.proposalOptions);
  const query = params.toString();
  return quotationPreviewPath(quotationId, serialNumber, query || undefined);
}

/**
 * Page-4 Overlay F adapter — shared DocumentOutputToolbar + quotation preview/export selection.
 */
export function QuotationDocumentOutputToolbar({
  quotationId,
  serialNumber,
  items,
  currency,
  issueDate,
  showOriginalCurrency,
  displayFxRateToEgp,
  exportTemplate,
  onExportTemplateChange,
  selectedItemIds,
  onSelectedItemIdsChange,
  exportRevision,
  busy,
  onClientLink,
  onSend,
  clientLinkLabel,
  linkDisabled,
  sendDisabled,
  hideSend = false,
  linkPending,
}: Props) {
  const directRates = useQuotationDirectRates();
  const [selectionOpen, setSelectionOpen] = useState(false);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [platformsLoading, setPlatformsLoading] = useState(false);

  const baseCreatorOptions = useMemo(
    () => buildQuotationCreatorOptions(items),
    [items]
  );
  const [creatorOptions, setCreatorOptions] = useState(baseCreatorOptions);

  useEffect(() => {
    setCreatorOptions(baseCreatorOptions);
  }, [baseCreatorOptions]);

  useEffect(() => {
    if (!selectionOpen) {
      setPlatformsLoading(false);
      return;
    }
    let cancelled = false;
    setPlatformsLoading(true);
    void enrichQuotationCreatorOptionsWithLinkedPlatforms(items, baseCreatorOptions).then(
      (enriched) => {
        if (cancelled) return;
        setCreatorOptions(enriched);
        setPlatformsLoading(false);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [selectionOpen, items, baseCreatorOptions]);

  const summarizeSelection = useCallback(
    (itemIds: string[]) => summarizeQuotationSelection(items, itemIds, currency ?? "EGP", { showOriginalCurrency, displayFxRateToEgp, directRates }),
    [items, currency, showOriginalCurrency, displayFxRateToEgp, directRates]
  );

  function openSelection(action: PendingAction) {
    setPending(action);
    setSelectionOpen(true);
  }

  function handleConfirm(selection: DocumentExportSelection) {
    if (!pending) return;
    const ids = selection.itemIds.length > 0 ? selection.itemIds : undefined;
    const platforms = selection.platforms?.length ? selection.platforms : undefined;

    if (pending.type === "preview") {
      const href = quotationPreviewHref(quotationId, serialNumber, pending.template, {
        exportRevision,
        itemIds: ids,
        platforms,
        listView: selection.listView,
      proposalOptions: selection.proposalOptions,
      });
      openDocumentPreview(href);
      return;
    }

    const href = buildExportHref(quotationId, pending.format, pending.template, {
      download: true,
      exportRevision,
      itemIds: ids,
      platforms,
      listView: selection.listView,
      proposalOptions: selection.proposalOptions,
    });
    triggerBrowserDownload(href);
  }

  return (
    <>
      <DocumentOutputToolbar
        templates={QUOTATION_TEMPLATE_OPTIONS}
        activeTemplateId={exportTemplate}
        onTemplateChange={(id) => onExportTemplateChange(id as QuotationTemplateVariant)}
        onOpenPreview={() => openSelection({ type: "preview", template: exportTemplate })}
        formats={QUOTATION_EXPORT_FORMATS.filter(f => exportTemplate === "creator-list-cost" || !isQuotationListTemplate(exportTemplate) || f.id !== "excel")}
        onExport={(formatId) =>
          openSelection({ type: "export", format: formatId, template: exportTemplate })
        }
        onClientLink={onClientLink}
        onSend={onSend}
        clientLinkLabel={clientLinkLabel}
        busy={busy || linkPending}
        linkDisabled={linkDisabled || linkPending}
        sendDisabled={sendDisabled}
        hideSend={hideSend}
        renderTrigger={({ children, disabled, primary, onClick }) => (
          <button
            type="button"
            disabled={disabled}
            className={cn("tw-b sm", primary && "pri")}
            onClick={onClick}
          >
            {children}
          </button>
        )}
      />

      <DocumentCreatorSelectionDialog
        allowListView={["creator-list", "creator-list-additions", "creator-list-package"].includes(pending?.template ?? exportTemplate)}
        open={selectionOpen}
        onOpenChange={setSelectionOpen}
        creators={creatorOptions}
        workspaceItemIds={selectedItemIds}
        onWorkspaceSelectionChange={onSelectedItemIdsChange}
        summarizeSelection={summarizeSelection}
        quotationTotalSource={{items, currency: currency || "EGP", issueDate}}
        proposalStorageKey={(pending?.template ?? exportTemplate) !== "creator-list-cost" && isQuotationListTemplate(pending?.template ?? exportTemplate) ? quotationId : undefined}
        title="Select creators for quotation"
        confirmLabel={pending?.type === "export" ? "Export" : "Open preview"}
        confirmDisabled={platformsLoading}
        onConfirm={handleConfirm}
      />
    </>
  );
}
