"use client";
import { formatDocumentNumberForDisplay } from "@/lib/documents/format-document-number";

import { RenameQuotationDialog } from "./rename-quotation-dialog";
import { QuotationUndoControls } from "./quotation-undo-controls";

import { QuotationText, QuotationLanguageSwitcher } from "./quotation-design-locale";

import { useEffect, useMemo, useOptimistic, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useRouter } from "next/navigation";
import {
  ArchiveIcon,
  CopyIcon,
  Loader2Icon,
  MoreHorizontalIcon,
  SendIcon,
  XCircleIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useConfirmAction } from "@/components/shared/confirm-action-provider";

import { createClientReviewFromQuotationAction } from "@/features/client-workspace/actions/create-from-quotation-action";
import {
  peekClientReviewShareAction,
  revealClientReviewLinkAction,
} from "@/features/client-workspace/actions/reveal-client-review-link-action";
import { ClientReviewSendDialog } from "@/features/client-workspace/components/client-review-send-dialog";
import { ClientReviewShareDialog } from "@/features/client-workspace/components/client-review-share-dialog";
import {
  readClientReviewShare,
  rememberClientReviewShare,
  reviewIdFromShareUrl,
} from "@/features/client-workspace/client-review-share-memory";
import {
  clientReviewShareHasLink,
  quotationClientShareRequiresSave,
  quotationIsMovedToCampaign,
} from "@/features/client-workspace/client-review-selection";
import { CLIENT_REVIEW_LINK_MISSING_MESSAGE } from "@/features/client-workspace/constants";
import { ClientWorkspaceDisplayToggles } from "@/features/commercial/components/show-original-currency-toggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GenerateOutputsLauncher } from "@/features/campaign-outputs/components/generate-outputs-launcher-lazy";
import { OpenCampaignStudioLauncher } from "@/features/campaign-outputs/components/open-campaign-studio-launcher";
import { seedFromQuotation } from "@/features/campaign-outputs/hydration/seed-adapters";
import { QuotationLifecycleSheet } from "@/features/quotations/components/quotation-lifecycle-sheet";
import { QuotationDocumentOutputToolbar } from "@/features/quotations/components/quotation-document-output-toolbar";
import { DiscoverySuiteJumpNav } from "@/features/discovery/components/design-system/discovery-suite-jump-nav";
import { formatDesignDate } from "@/lib/design/format-design-date";
import { useQuotationManualSave } from "./quotation-manual-save";
import {
  archiveQuotation,
  duplicateQuotation,
  setQuotationHideCostAndFees,
  setQuotationShowPackageVat,
  setQuotationShowOriginalCurrency,
  updateQuotationHeader,
} from "@/features/quotations/actions";
import {
  quotationDetailPath,
  QUOTATIONS_LIST_PATH,
  QUOTATION_STATUS_LABELS,
} from "@/features/quotations/constants";
import type { QuotationTemplateVariant } from "@/features/quotations/export/quotation-template";
import type { PromoteWizardOptions, QuotationDetail } from "@/features/quotations/types";
import type { QuotationClientReviewView } from "@/features/quotations/quotation-client-review";

type Props = {
  detail: QuotationDetail;
  displayCurrency?: string;
  displayFxRateToEgp?: number;
  foreignDisplay?: boolean;
  promoteOptions: PromoteWizardOptions;
  hasUnsavedChanges: boolean;
  savePending: boolean;
  onSave: () => void;
  onDiscard: () => void;
  exportTemplate: QuotationTemplateVariant;
  onExportTemplateChange: (template: QuotationTemplateVariant) => void;
  selectedItemIds?: string[];
  onSelectedItemIdsChange?: (itemIds: string[]) => void;
  clientReview?: QuotationClientReviewView | null;
  /** Masthead metrics strip (HTML `.tw-ms2`) — rendered inside tw-mast. */
  metricsSlot?: ReactNode;
  lineCount?: number;
  creatorCount?: number;
  showGpConflict?: boolean;
  onOpenCommercial?: () => void;
};

export function QuotationWorkspaceHeader({
  detail,
  displayCurrency,
  displayFxRateToEgp,
  foreignDisplay,
  promoteOptions,
  hasUnsavedChanges,
  savePending,
  onSave,
  onDiscard,
  exportTemplate,
  onExportTemplateChange,
  selectedItemIds,
  onSelectedItemIdsChange,
  clientReview,
  metricsSlot,
  lineCount,
  creatorCount,
  showGpConflict = false,
  onOpenCommercial,
}: Props) {
  const router = useRouter();
  const { confirm } = useConfirmAction();
  const { saveStatus } = useQuotationManualSave();
  const [pending, startTransition] = useTransition();
  const [linkPending, startLinkTransition] = useTransition();
  const [displayPending, startDisplayTransition] = useTransition();
  const [lifecycleOpen, setLifecycleOpen] = useState(false);
  const [lifecycleTab, setLifecycleTab] = useState<"links" | "activity">("links");
  const [shareOpen, setShareOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareReviewNumber, setShareReviewNumber] = useState<number | undefined>(undefined);
  const shareScope = { source: "quotation" as const, id: detail.id };
  const movedToCampaign = quotationIsMovedToCampaign(detail);
  // localStorage is client-only — do not read in useState init (hydration #418).
  const [hasLink, setHasLink] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [showOriginalCurrency, setOptimisticShowOriginalCurrency] = useOptimistic(
    Boolean(detail.showOriginalCurrency)
  );
  const [showPackageVat, setOptimisticShowPackageVat] = useOptimistic(Boolean(detail.showPackageVat));
  const [hideCostAndFees, setOptimisticHideCostAndFees] = useOptimistic(
    Boolean(detail.hideCostAndFees)
  );
  const campaignSeed = useMemo(() => seedFromQuotation(detail), [detail]);

  useEffect(() => {
    const scope = { source: "quotation" as const, id: detail.id };
    setHasLink(Boolean(readClientReviewShare(scope)));
    void peekClientReviewShareAction({ source: "quotation", quotationId: detail.id }).then((result) => {
      setHasLink(clientReviewShareHasLink(result.exists, Boolean(readClientReviewShare(scope))));
      if (result.reviewNumber != null) setShareReviewNumber(result.reviewNumber);
    });
  }, [detail.id]);

  function rememberShare(url: string, reviewNumber: number) {
    setShareUrl(url);
    setShareReviewNumber(reviewNumber);
    setHasLink(true);
    const reviewId = reviewIdFromShareUrl(url);
    if (reviewId) rememberClientReviewShare(shareScope, { url, reviewNumber, reviewId });
  }

  function runLinkButton() {
    if (
      quotationClientShareRequiresSave({
        hasUnsavedChanges,
        hasExistingLink: hasLink,
        movedToCampaign,
      })
    ) {
      toast.error("Save the quotation first.");
      return;
    }
    startLinkTransition(async () => {
      const cached = readClientReviewShare(shareScope);
      if (cached) {
        setShareUrl(cached.url);
        setShareReviewNumber(cached.reviewNumber);
        setHasLink(true);
        setShareOpen(true);
        return;
      }
      const revealed = await revealClientReviewLinkAction({
        source: "quotation",
        quotationId: detail.id,
      });
      if (revealed.ok) {
        rememberShare(revealed.url, revealed.reviewNumber);
        setShareOpen(true);
        return;
      }
      if (revealed.message !== CLIENT_REVIEW_LINK_MISSING_MESSAGE) {
        toast.error(revealed.message);
        return;
      }
      const res = await createClientReviewFromQuotationAction({ quotationId: detail.id });
      if (!res.ok) {
        toast.error(res.message, {
          description: res.blockers.slice(0, 4).join(" "),
        });
        return;
      }
      rememberShare(res.url, res.reviewNumber);
      setShareOpen(true);
    });
  }

  function runSendToClient() {
    if (
      quotationClientShareRequiresSave({
        hasUnsavedChanges,
        hasExistingLink: hasLink,
        movedToCampaign,
      })
    ) {
      toast.error("Save the quotation first.");
      return;
    }
    setSendOpen(true);
  }

  async function runStatus(status: "under_review" | "cancelled") {
    if (status === "cancelled" && !(await confirm({ title: "Cancel quotation?", description: `Cancel ${formatDocumentNumberForDisplay(detail.serial_number ?? detail.name)}?`, confirmLabel: "Cancel quotation", variant: "destructive" }))) return;
    startTransition(async () => {
      const res = await updateQuotationHeader({ id: detail.id, status });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(status === "under_review" ? "Submitted for review." : "Quotation cancelled.");
      router.refresh();
    });
  }

  function runDuplicateQuotation() {
    if (hasUnsavedChanges || savePending) { toast.error("Save your quotation changes first."); return; }
    startTransition(async () => {
      const result = await duplicateQuotation(detail.id);
      if (!result.ok || !result.data) { toast.error(result.message); return; }
      toast.success(result.message);
      router.push(quotationDetailPath(result.data.id));
    });
  }

  async function runArchive() {
    if (!(await confirm({ title: "Archive quotation?", description: `Archive ${formatDocumentNumberForDisplay(detail.serial_number ?? detail.name)}? It will be removed from the active quotations list.`, confirmLabel: "Archive quotation", variant: "destructive" }))) return;
    startTransition(async () => {
      const res = await archiveQuotation(detail.id);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success("Quotation archived.");
      router.refresh();
    });
  }

  const statusLabel = detail.is_expired
    ? "Expired"
    : (QUOTATION_STATUS_LABELS[detail.status] ?? detail.status);

  return (
    <>
      <header className="q-head" data-workspace-full-header><div className="q-head__in">
        <div className="q-head__nav">
          <Link href={QUOTATIONS_LIST_PATH} className="q-b q-b--sm q-b--ghost"><QuotationText>← Back to quotations</QuotationText></Link>
          <span className="q-crumb"><Link href="/discovery/search"><QuotationText>Discovery</QuotationText></Link> / <Link href={QUOTATIONS_LIST_PATH}><QuotationText>Client quotations</QuotationText></Link> / <b>{formatDocumentNumberForDisplay(detail.serial_number)}</b> /
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="q-p q-p--wrn" aria-label={`Quotation version ${detail.version_number}`}
                disabled={savePending || hasUnsavedChanges}
                title={hasUnsavedChanges ? "Save or discard changes before switching versions" : "View quotation versions"}>
                Version {detail.version_number} ▾
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" aria-label="Quotation versions">
              {[...detail.version_chain].sort((a, b) => b.version_number - a.version_number).map((version, index) => (
                <DropdownMenuItem key={version.id} asChild>
                  <Link href={quotationDetailPath(version.id, version.serial_number)}
                    aria-current={version.id === detail.id ? "page" : undefined}>
                    Version {version.version_number} · {QUOTATION_STATUS_LABELS[version.status]}
                    {index === 0 ? " · Latest" : ""}{version.id === detail.id ? " ✓" : ""}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          </span>
          <span className="q-sp" />

          <QuotationLanguageSwitcher />
        </div>
        <div className="q-head__t">
          <span className="q-ref">{formatDocumentNumberForDisplay(detail.serial_number)}</span><h1>{detail.name}</h1>
          {detail.canManage && !detail.is_archived && detail.status !== "archived" && <RenameQuotationDialog key={detail.id} id={detail.id} name={detail.name} disabled={savePending || pending} />}
          <span className={`q-p ${detail.is_expired || ["cancelled", "rejected"].includes(detail.status) ? "q-p--bad" : ["approved", "accepted"].includes(detail.status) ? "q-p--ok" : "q-p--wrn"}`}><QuotationText>{statusLabel}</QuotationText></span>
          <span className="q-sp" />
          <button type="button" className="q-b q-b--pri" onClick={runSendToClient} disabled={!detail.canManage || detail.status === "cancelled" || detail.status === "archived" || Boolean(detail.is_archived)}><QuotationText>Send to client</QuotationText></button>
        </div>
        <div className="q-head__meta">
          <b>{creatorCount ?? 0}</b> <QuotationText>creators</QuotationText> <span className="q-dot" /><b>{lineCount ?? 0}</b> <QuotationText>lines</QuotationText> <span className="q-dot" />
          {detail.shortlist_id ? <Link className="q-link" href={`/discovery/shortlists/${detail.shortlist_id}`}><QuotationText>Shortlist</QuotationText> {formatDocumentNumberForDisplay(detail.shortlist_serial)} ↗</Link> : <span><QuotationText>Shortlist</QuotationText>: <QuotationText>Not linked</QuotationText></span>}
          <span className="q-dot" />
          {detail.campaign_header_id ? <Link className="q-link" href={`/campaigns/${detail.campaign_header_id}`}><QuotationText>Campaign</QuotationText> {formatDocumentNumberForDisplay(detail.campaign_document_number)} ↗</Link> : <span><QuotationText>Campaign</QuotationText>: <span className="q-p"><QuotationText>Not linked</QuotationText></span></span>}
          <span className="q-dot" /><span className="q-sync" tabIndex={0} title={detail.sync_enabled ? "Commercial changes automatically sync with the linked shortlist while this quotation is Draft or Under review." : "Automatic commercial sync with the linked shortlist is off for this quotation status. This preserves the quotation's own prices; it does not mean every field is read-only."}><s aria-hidden /><QuotationText>{detail.sync_enabled ? "Live sync" : "Snapshot locked"}</QuotationText></span>
          <span className="q-sp" />
          <span><QuotationText>Valid to</QuotationText> <b>{detail.validity_date ? formatDesignDate(detail.validity_date) : "Not set"}</b></span>
          {detail.valid_days_remaining != null && <span className="q-p q-p--wrn">{detail.is_expired ? <QuotationText>Expired</QuotationText> : <>{detail.valid_days_remaining} <QuotationText>days left</QuotationText></>}</span>}

        </div>
        {metricsSlot}
      </div></header>
      <div className="q-wrap q-header-tools qx q-redesign-body">
        {detail.is_expired && <div className="q-banner q-banner--bad" role="status"><b>This quotation has expired.</b><span>Review its validity date in Document details.</span></div>}
        {saveStatus === "error" && <div className="q-banner q-banner--bad" role="alert"><span>Save failed. Your pending edits are still available on this page.</span><button type="button" className="q-b q-b--sm" disabled={savePending} onClick={onSave}><QuotationText>Retry save</QuotationText></button></div>}
        {showGpConflict && <div className="q-banner q-banner--wrn" role="status"><span><QuotationText>Commercial totals do not reconcile: total margin must equal GP before agency fees plus agency fees. Review Cost detail before submitting.</QuotationText></span></div>}
        {!detail.canManage && <div className="q-banner q-banner--info">Read-only — you can view this quotation; editing requires permission.</div>}
                    <div className="q-actions">
              {detail.canManage ? (
                <button
                  type="button"
                  data-action-tone="success" className="tw-b sm pri"
                  disabled={savePending || !hasUnsavedChanges}
                  onClick={onSave}
                >
                  {savePending ? (
                    <Loader2Icon className="size-3.5 animate-spin" aria-hidden />
                  ) : null}
                  <QuotationText>Save</QuotationText></button>
              ) : null}
              {detail.canManage && <button type="button" data-action-tone="warning" className="tw-b sm"
                disabled={savePending || !hasUnsavedChanges} onClick={onDiscard}>
                <QuotationText>Discard changes</QuotationText>
              </button>}
              <span role="status" className={`q-save ${savePending ? "is-saving" : saveStatus === "error" ? "is-failed" : hasUnsavedChanges ? "is-dirty" : "is-saved"}`}>
                <s aria-hidden /><span><QuotationText>{savePending ? "Saving…" : saveStatus === "error" ? "Save failed — retry" : hasUnsavedChanges ? "Unsaved changes" : "All changes saved"}</QuotationText></span>
              </span>
              <QuotationUndoControls disabled={savePending || !detail.canManage} />
              <span className="q-actions__div" aria-hidden />
              <Popover>
                <PopoverTrigger asChild><button type="button" className="tw-b sm"><QuotationText>Display</QuotationText></button></PopoverTrigger>
                <PopoverContent align="end" className="tq-redesign qx q-redesign-body q-display-popover">
                  <h3><QuotationText>Client presentation</QuotationText></h3>
        <div className="q-toggles">
          <ClientWorkspaceDisplayToggles
                          showOriginalCurrency={showOriginalCurrency}
                          hideCostAndFees={hideCostAndFees}
                          showPackageVat={showPackageVat}
                          onShowPackageVatChange={(value) => {
                            startDisplayTransition(async () => {
                              setOptimisticShowPackageVat(value);
                              try {
                                const result = await setQuotationShowPackageVat({ quotationId: detail.id, value });
                                if (!result.ok) toast.error(result.message);
                                // The action revalidates this page. A second router refresh
                                // needlessly remounts quotation controls during the transition.
                              } catch {
                                toast.error("Unable to save VAT setting. Please try again.");
                              }
                            });
                          }}
                          disabled={pending || displayPending || !detail.canManage}
                          onShowOriginalCurrencyChange={(value) => {
                            startTransition(async () => {
                              setOptimisticShowOriginalCurrency(value);
                              const result = await setQuotationShowOriginalCurrency({
                                quotationId: detail.id,
                                value,
                              });
                              if (!result.ok) {
                                toast.error(result.message);
                                return;
                              }
                              router.refresh();
                            });
                          }}
                          onHideCostAndFeesChange={(value) => {
                            startTransition(async () => {
                              setOptimisticHideCostAndFees(value);
                              const result = await setQuotationHideCostAndFees({
                                quotationId: detail.id,
                                value,
                              });
                              if (!result.ok) {
                                toast.error(result.message);
                                return;
                              }
                              router.refresh();
                            });
                          }}
                        />
          <span className="q-help">AF = agency fees. Client presentation settings apply to linked reviews and outputs.</span>
        </div>
                </PopoverContent>
              </Popover>
              <Popover>
                <PopoverTrigger asChild><button type="button" className="tw-b sm"><QuotationText>Discovery</QuotationText></button></PopoverTrigger>
                <PopoverContent align="end" className="tq-redesign qx q-redesign-body q-discovery-popover"><DiscoverySuiteJumpNav /></PopoverContent>
              </Popover>
              <QuotationDocumentOutputToolbar
                quotationId={detail.id}
                serialNumber={detail.serial_number}
                issueDate={detail.issue_date}
                items={detail.items}
                currency={displayCurrency ?? detail.currency}
                displayFxRateToEgp={displayFxRateToEgp}
                showOriginalCurrency={foreignDisplay || showOriginalCurrency}
                exportTemplate={exportTemplate}
                onExportTemplateChange={onExportTemplateChange}
                selectedItemIds={selectedItemIds}
                onSelectedItemIdsChange={onSelectedItemIdsChange}
                exportRevision={detail.updated_at}
                busy={pending}
                onClientLink={detail.canManage ? runLinkButton : () => undefined}
                onSend={detail.canManage ? runSendToClient : () => undefined}
                clientLinkLabel="Client link"
                hideSend
                linkDisabled={!detail.canManage || linkPending}
                linkPending={linkPending}
                sendDisabled={
                  !detail.canManage ||
                  detail.status === "cancelled" ||
                  detail.status === "archived" ||
                  Boolean(detail.is_archived)
                }
              />
              <button type="button" className="b" onClick={onOpenCommercial}>Commercial workspace</button>
              <OpenCampaignStudioLauncher
                seed={campaignSeed}
                tab="studio"
                workspace={{ type: "quotation", id: detail.id }}
                showIcon={false}
                buttonClassName="tw-b sm pri"
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    disabled={pending}
                    aria-label="Quotation actions"
                    className="tw-b sm disabled:opacity-50"
                  >
                    <MoreHorizontalIcon className="size-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem
                    onSelect={() => {
                      setLifecycleTab("links");
                      setLifecycleOpen(true);
                    }}
                  >
                    <QuotationText>Links &amp; actions</QuotationText></DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => {
                      setLifecycleTab("activity");
                      setLifecycleOpen(true);
                    }}
                  >
                    <QuotationText>Activity</QuotationText></DropdownMenuItem>
                  {detail.canManage ? (
                    <>
                      <DropdownMenuSeparator />
                      <div
                        className="px-1.5 py-1"
                        onPointerDown={(e) => e.preventDefault()}
                      >
                        <GenerateOutputsLauncher
                          seed={campaignSeed}
                          tab="outputs"
                          workspace={{ type: "quotation", id: detail.id }}
                          tone="toolbar"
                          triggerClassName="tw-b sm w-full justify-start"
                        />
                      </div>
                    </>
                  ) : null}
                  {detail.canManage && <DropdownMenuItem onSelect={runDuplicateQuotation} disabled={pending || savePending}>
                    <CopyIcon className="size-3.5" />
                    <QuotationText>Duplicate quotation</QuotationText>
                  </DropdownMenuItem>}
                  {detail.canManage && detail.status === "draft" ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onSelect={() => runStatus("under_review")}
                        disabled={pending}
                      >
                        <SendIcon className="size-3.5" />
                        <QuotationText>Submit for review</QuotationText></DropdownMenuItem>
                    </>
                  ) : null}
                  {detail.canManage &&
                  detail.status !== "cancelled" &&
                  detail.status !== "archived" ? (
                    <DropdownMenuItem
                      onSelect={() => runStatus("cancelled")}
                      disabled={pending}
                    >
                      <XCircleIcon className="size-3.5" />
                      <QuotationText>Cancel quotation</QuotationText></DropdownMenuItem>
                  ) : null}
                  {detail.canManage && !detail.is_archived ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={runArchive}
                        disabled={pending}
                      >
                        <ArchiveIcon className="size-3.5" />
                        <QuotationText>Archive</QuotationText></DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
      </div>

      <QuotationLifecycleSheet
        detail={detail}
        promoteOptions={promoteOptions}
        open={lifecycleOpen}
        onOpenChange={setLifecycleOpen}
        defaultTab={lifecycleTab}
      />
      <ClientReviewShareDialog
        campaignName={detail.campaign_name || detail.name}
        open={shareOpen}
        onOpenChange={setShareOpen}
        url={shareUrl}
        reviewNumber={shareReviewNumber}
        status={clientReview?.status ?? detail.status}
        version={detail.version}
        documentLabel={formatDocumentNumberForDisplay(detail.serial_number ?? detail.name)}
        linkEnabled={hasLink}
      />
      <ClientReviewSendDialog
        open={sendOpen}
        onOpenChange={setSendOpen}
        quotationId={detail.id}
        clientId={detail.client_id}
        onSent={() => setHasLink(true)}
      />
    </>
  );
}
