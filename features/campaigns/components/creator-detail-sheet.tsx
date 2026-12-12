"use client";
import { CreatorCategoryEditor } from "@/features/discovery/components/creator-category-editor";
import { sameCreatorIdentity } from "@/lib/creators/same-creator-identity";
import { invalidateCreatorCard, loadCreatorCardPart, loadCreatorCardProfile } from "@/features/discovery/lib/creator-card-cache";
import { useRouter } from "next/navigation";
import { DocumentWindowLink } from "@/components/navigation/document-window-link";
import { vendorDetailPath } from "@/lib/routing/entity-paths";
import type { loadCreatorBankAccounts } from "@/features/creator-payments/actions";
import { SimilarCreatorActions, type SimilarCreatorTarget } from "@/features/discovery/components/similar-creator-actions";
import { stashCompareQueue } from "@/features/discovery/components/creator-compare/compare-storage";
import { AddToShortlistDialog } from "@/features/discovery/shortlists/components/add-to-shortlist-dialog";
import { addUnifiedCreatorsToShortlists, describeAddOutcome } from "@/features/discovery/shortlists/add-to-shortlist-client";
import { addItemsToQuotation, listShortlistsForImport } from "@/features/quotations/actions";
import { buildQuotationSeedFromCreator } from "@/features/quotations/shortlist-seeds";


import { useEffect, useRef, useState, type ReactNode } from "react";

import { CreatorDetailSheetIdentityCard } from "@/features/campaigns/components/creator-detail-sheet-identity-card";
import {
  DiscoverySuiteCreatorProfile,
  buildDiscoveryPackCreatorMeta,
  formatDiscoveryPackQuoteReference,
  formatDiscoveryPackRelativeAge,
} from "@/features/discovery/components/design-system/discovery-suite-creator-profile";
import { DiscoverySuiteCreatorProfileTabs } from "@/features/discovery/components/design-system/discovery-suite-creator-profile-tabs";
import {
  BadgeCheckIcon,
  GitMergeIcon,
  DollarSignIcon,
  ExternalLinkIcon,
  ImageIcon,
  Loader2Icon,
  LinkIcon,
  MailIcon,
  Maximize2Icon,
  PanelLeftIcon,
  PencilIcon,
  PhoneIcon,
  PlusIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  TextQuoteIcon,
  TrendingUpIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RefreshCreatorMenu } from "@/features/discovery/enrichment/components/refresh-creator-menu";
import { AddCreatorPlatformDialog } from "@/features/discovery/components/add-creator-platform-dialog";
import { DeleteCreatorPlatformDialog } from "@/features/discovery/delete-platform/delete-creator-platform-dialog";
import { EditCreatorAveragePriceDialog } from "@/features/discovery/components/edit-creator-average-price-dialog";
import { EditCreatorContactDialog } from "@/features/discovery/components/edit-creator-contact-dialog";
import { EditCreatorProfileUrlDialog } from "@/features/discovery/components/edit-creator-profile-url-dialog";
import { updateCreatorPrCategoryAction, updateCreatorCountryAction, updateCreatorCategoriesAction } from "@/features/discovery/creator-profile/update-creator-commercial-actions";
import {
  CombineCreatorsDialog,
  type CombineCreatorsMergedMeta,
} from "@/features/discovery/components/combine-creators-dialog";
import { RecentPublicationsGallery } from "@/features/discovery/enrichment/components/recent-publications-gallery";
import {
  resolveCreatorEnrichmentStatus,
  type CreatorEnrichmentStatus,
} from "@/features/discovery/enrichment/status";
import {
  addCreatorToCampaignShortlistAction,
  getCreatorHistoricalMetricsAction,
  getSimilarCreatorsAction,
} from "@/features/campaigns/creator-discovery-actions";
import { startLoadTimer } from "@/lib/performance/progressive-load";
import { getInfluencerQuotationPriceReferenceAction } from "@/features/quotations/actions";
import { CreatorQuotationPriceReferencePanel } from "@/components/creator/creator-quotation-price-reference-panel";
import {
  CreatorDetailsSummaryCard,
  formatThinkwayStarLabel,
} from "@/features/discovery/components/creator-details-summary-card";
import { buildDiscoveryCreatorViewModel } from "@/features/discovery/view-models/discovery-creator-view-model";
import {
  CREATOR_DETAIL_SHEET_MAX_WIDTH_PX,
} from "@/features/discovery/components/design-system/discovery-design-tokens";
import type { CreatorQuotationPriceReference } from "@/lib/creators/quotation-price-reference";
import { CreatorCountriesDisplay } from "@/components/creator/creator-countries-display";
import { formatCreatorCountryLabels, resolveCreatorFollowersCount } from "@/lib/creators/creator-display-utils";
import { formatCreatorRecencyLabel } from "@/lib/creators/creator-hover-details";
import { resolveCreatorCountryCodes } from "@/lib/creators/country-inference";
import { getInfluencerTier, normalizeInfluencerTier } from "@/lib/creators/influencer-tier";
import {
  creatorHasPrCategory,
  withPrCategoryToggled,
} from "@/lib/creators/category-keywords";
import { platformLabel } from "@/features/campaigns/line-assignment";
import { isAssignableCreator } from "@/lib/creators/adapters";
import {
  projectCreatorPlatformView,
  sortPlatformsStable,
} from "@/lib/creators/creator-centric";
import {
  resolveDiscoveryCreatorDisplayCategories,
  takeDiscoveryCategoryChips,
} from "@/lib/creators/creator-display-categories";
import { creatorHasAnyContact, resolveCreatorContactSections, type CreatorContactFields } from "@/lib/creators/contact-info";
import { creatorListRowEquivalent } from "@/lib/creators/creator-list-row-equivalent";
import { shouldPreventCreatorDetailSheetOutsideDismiss } from "@/lib/creators/creator-detail-sheet-open-policy";
import {
  CREATOR_METRIC_DEFINITIONS,
  resolveCreatorEngagementMetricBundle,
} from "@/lib/creators/creator-metric-definitions";
import type {
  CreatorHistoricalMetrics,
  MetricConfidenceLevel,
  MetricWithConfidence,
  UnifiedCreatorPlatform,
  UnifiedCreatorResult,
} from "@/lib/creators/types";
import { AB } from "@/lib/discovery/suite/helpers";
import { resolvePrimaryProfileUrl } from "@/lib/discovery/profile-url";
import { PlatformIcon } from "@/lib/performance/platform-icon";
import { formatPricing, parseRateCard } from "@/features/vendors/utils";
import { cn } from "@/lib/utils";
import { creatorCardV2 } from "@/lib/creators/creator-card-v2";
import { toast } from "sonner";
import { RestoreCreatorIdentityButton } from "@/features/discovery/delete-platform/restore-identity-button";
import { CreatorMergeHistoryButton } from "@/features/discovery/merge-creators/history-button";

export type CreatorDetailSheetUpdateMeta = {
  forceListSync?: boolean;
  removedUnifiedId?: string;
  removedInfluencerId?: string | null;
};

export type CreatorDetailSheetPresentation = "sheet" | "discoveryPack";

type Props = {
  similarTarget?: SimilarCreatorTarget;
  workspaceReference?: string;
  workspaceLabel?: string;
  contextTabLabel?: string;
  contextFooter?: ReactNode;
  bankSlot?: ReactNode;
  stackDepth?: number;
  creator: UnifiedCreatorResult | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAssign?: (creator: UnifiedCreatorResult) => void;
  onCreatorUpdated?: (
    creator: UnifiedCreatorResult,
    meta?: CreatorDetailSheetUpdateMeta
  ) => void;
  campaignHeaderId?: string;
  /** When false, clicking quotation/list rows outside the sheet closes it. Default keeps Discovery row-switch UX. */
  preserveOpenOnCreatorRows?: boolean;
  /**
   * `sheet` — Campaign/Studio right drawer (default).
   * `discoveryPack` — Discovery Overlay A centered `.tw-cp` modal.
   */
  presentation?: CreatorDetailSheetPresentation;
  /**
   * Label for the assign action, when `onAssign` is set. Studio replaces a
   * creator rather than assigning a quotation line, and the button says so.
   */
  assignLabel?: string;
  /**
   * Identity the caller already holds, for the moment before the unified
   * record resolves.
   *
   * Without it a caller that opens the sheet on click has nothing to render —
   * this component returns null with no creator — so Studio showed a different
   * component for those seconds and swapped it out. With it, the canonical pack
   * opens immediately, empty of metrics and honest about loading, and fills in
   * when the record arrives. Nothing here is invented: it is the identity from
   * the card that was clicked.
   */
  /** Caller just resolved core DNA; avoid fetching it twice on initial open. */
  coreDetailLoaded?: boolean;
  includeSavedAnalytics?: boolean;
  pendingIdentity?: {
    displayName: string;
    handle?: string | null;
    avatarUrl?: string | null;
    profileUrl?: string | null;
    platform?: string | null;
    countryLabel?: string | null;
  } | null;
  /**
   * Optional caller-owned block rendered at the top of the Overview tab.
   *
   * Studio uses it to keep its executive planning recommendation alongside the
   * creator's real Discovery detail, instead of maintaining a second detail
   * view. Discovery passes nothing and renders exactly as before.
   */
  contextSlot?: ReactNode;
};

/**
 * `campaign` exists only when a caller supplies `contextSlot` — Studio's
 * campaign-specific intelligence. It is the first tab there, so Studio opens on
 * its own Home area inside the canonical profile shell rather than in a
 * separate drawer.
 */
type DetailTab = "campaign" | "bank" | "overview" | "contact" | "publications" | "confidence" | "similar";

function CreatorBankSummary({ creatorId }: { creatorId: string }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof loadCreatorBankAccounts>>>();
  useEffect(() => {
    const request = new AbortController();
    const search = new URLSearchParams({ creatorId, view: "summary" });
    void fetch(`/api/creator-bank-accounts?${search}`, { cache: "no-store", signal: request.signal })
      .then(response => response.json())
      .then(value => { if (!request.signal.aborted) setResult(value); })
      .catch(() => {
        if (!request.signal.aborted) setResult({ ok: false, message: "Bank details could not be loaded." });
      });
    return () => request.abort();
  }, [creatorId]);

  if (!result) return <p role="status">Loading bank details…</p>;
  if (!result.ok) return <p role="alert">{result.message}</p>;
  return <section className="cc2-bank-summary" aria-label="Creator bank details">
    <h3>Saved bank accounts</h3>
    {result.accounts.length ? <ul>{result.accounts.map(({ id, isDefault, bank }) => (
      <li key={id}>
        <strong>{bank.bank_name || "Bank account"}</strong>
        <span>{[bank.beneficiary_name, bank.currency, (bank.iban || bank.account_number) && `•••• ${bank.iban || bank.account_number}`, isDefault && "Default"].filter(Boolean).join(" · ")}</span>
      </li>
    ))}</ul> : <p>{result.defaultBank.iban || result.defaultBank.account_number
      ? [result.defaultBank.bank_name, result.defaultBank.currency, `•••• ${result.defaultBank.iban || result.defaultBank.account_number}`].filter(Boolean).join(" · ")
      : "No bank accounts saved."}</p>}
    {result.canEdit && <DocumentWindowLink className="tw-b sm" href={vendorDetailPath(creatorId) + "?tab=billing"}>Manage bank details</DocumentWindowLink>}
  </section>;
}


const CREATOR_DETAIL_SHEET_STYLE = {
  width: `min(${Math.max(CREATOR_DETAIL_SHEET_MAX_WIDTH_PX, 920)}px, 100vw)`,
  maxWidth: `${Math.max(CREATOR_DETAIL_SHEET_MAX_WIDTH_PX, 920)}px`,
} as const;

const CREATOR_DETAIL_SHEET_CLASS = cn(
  "creator-detail-sheet flex flex-col gap-0 overflow-hidden border-l border-border bg-[#f8fafc] p-0",
  "!inset-y-0 !right-0 !left-auto !h-full !max-h-none",
  "rounded-none shadow-[-8px_0_40px_rgba(15,23,42,0.1)] dark:shadow-[-8px_0_40px_rgba(0,0,0,0.35)]"
);

const DETAIL_TAB_TRIGGER_CLASS = cn(
  "rounded-none px-0 shadow-none",
  "mr-5 after:!bottom-0 after:h-0.5 after:bg-[#0057FF]"
);

const CONFIDENCE_DOT: Record<MetricConfidenceLevel, string> = {
  estimated: "bg-muted-foreground/40",
  inferred: "bg-amber-500",
  verified: "bg-emerald-500",
  oauth_verified: "bg-sky-500",
};

const CONFIDENCE_LABEL: Record<MetricConfidenceLevel, string> = {
  estimated: "Estimated",
  inferred: "Inferred",
  verified: "Verified",
  oauth_verified: "OAuth verified",
};

function formatCount(value: number | null | undefined): string {
  if (value == null) return "—";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(Math.round(value));
}

function SectionTitle({ icon, children, action }: { icon: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="creator-detail-sheet-section-title">
      <span className="creator-detail-sheet-section-title__icon" aria-hidden>
        {icon}
      </span>
      <h3 className="creator-detail-sheet-section-title__text">{children}</h3>
      {action ? <div className="ml-auto shrink-0">{action}</div> : null}
    </div>
  );
}

function DetailSection({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn("creator-detail-sheet-section", className)}>
      {children}
    </section>
  );
}

function ProfileTagChips({
  tags,
  variant,
}: {
  tags: string[];
  variant: "hashtag" | "mention";
}) {
  if (tags.length === 0) {
    return <span className="text-[11px] text-muted-foreground/60">None tagged</span>;
  }

  const chipClass =
    variant === "hashtag"
      ? "creator-detail-sheet-tag--hashtag"
      : "creator-detail-sheet-tag--mention";

  return (
    <div className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <span key={tag} className={cn("creator-detail-sheet-tag", chipClass)}>
          {tag}
        </span>
      ))}
    </div>
  );
}

function ContactFieldRow({
  label,
  value,
  href,
  external,
}: {
  label: string;
  value: string;
  href: string;
  external?: boolean;
}) {
  return (
    <div>
      <p className="mb-0.5 text-[10px] font-bold uppercase tracking-[0.05em] text-muted-foreground">
        {label}
      </p>
      <a
        href={href}
        target={external ? "_blank" : undefined}
        rel={external ? "noopener noreferrer" : undefined}
        className="inline-flex items-center gap-1 text-[12px] text-blue-600 hover:underline dark:text-blue-400"
      >
        <span className="break-all">{value}</span>
        {external ? <ExternalLinkIcon className="size-3 shrink-0" aria-hidden /> : null}
      </a>
    </div>
  );
}

function KpiCard({
  label,
  metric,
  suffix = "",
  description,
}: {
  label: string;
  metric: MetricWithConfidence;
  suffix?: string;
  description?: string;
}) {
  return (
    <div className="creator-detail-sheet-kpi-card" title={description}>
      <div className="creator-detail-sheet-kpi-card__label-row">
        <span
          className={cn("creator-detail-sheet-kpi-card__confidence", CONFIDENCE_DOT[metric.confidence])}
          title={CONFIDENCE_LABEL[metric.confidence]}
        />
        <p className="creator-detail-sheet-kpi-card__label">{label}</p>
      </div>
      <p className="creator-detail-sheet-kpi-card__value">
        {metric.value == null ? "—" : `${formatCount(metric.value)}${suffix}`}
      </p>
    </div>
  );
}

function ContactFieldsGroup({ contact }: { contact: CreatorContactFields }) {
  return (
    <div className="space-y-3.5">
      {contact.contact_email ? (
        <ContactFieldRow
          label="Email"
          value={contact.contact_email}
          href={`mailto:${contact.contact_email}`}
        />
      ) : null}
      {contact.contact_phone ? (
        <ContactFieldRow
          label="Phone"
          value={contact.contact_phone}
          href={`tel:${contact.contact_phone.replace(/\s/g, "")}`}
        />
      ) : null}
      {contact.contact_links.length > 0 ? (
        <div>
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.05em] text-muted-foreground">
            {contact.contact_links.length === 1 ? "Website" : "Links"}
          </p>
          <div className="space-y-2">
            {contact.contact_links.map((link, index) => (
              <a
                key={`${link}-${index}`}
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-start gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2.5 text-[12px] text-blue-600 transition-colors hover:bg-muted/40 dark:text-blue-400"
              >
                <LinkIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span className="min-w-0 break-all">
                  {contact.contact_links.length > 1 ? (
                    <span className="mr-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {index + 1}
                    </span>
                  ) : null}
                  {link.replace(/^https?:\/\//i, "")}
                </span>
                <ExternalLinkIcon className="ml-auto size-3 shrink-0" aria-hidden />
              </a>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ContactPanel({
  identityCreator,
  platforms,
  enrichmentStatus,
  onEditContact,
  onEnrichmentStatusChange,
  onCreatorUpdated,
}: {
  identityCreator: UnifiedCreatorResult;
  platforms: UnifiedCreatorResult["platforms"];
  enrichmentStatus: CreatorEnrichmentStatus;
  onEditContact: () => void;
  onEnrichmentStatusChange: (status: CreatorEnrichmentStatus) => void;
  onCreatorUpdated: (creator: UnifiedCreatorResult) => void;
}) {
  const contactSections = resolveCreatorContactSections({
    platforms,
    contact_email: identityCreator.contact_email,
    contact_phone: identityCreator.contact_phone,
    contact_links: identityCreator.contact_links,
  });
  const hasContact = contactSections.length > 0;
  const canEdit = Boolean(identityCreator.influencer_id);
  const canEnrich = Boolean(identityCreator.influencer_id);

  return (
    <DetailSection className="border-b-0">
      <SectionTitle
        icon={<MailIcon className="size-3" />}
        action={
          canEdit && hasContact ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 px-2.5 text-[11px]"
              onClick={onEditContact}
            >
              <PencilIcon className="size-3" aria-hidden />
              Edit contact
            </Button>
          ) : null
        }
      >
        Contact information
      </SectionTitle>
      {contactSections.length > 1 ? (
        <p className="mb-3 text-[11px] leading-relaxed text-muted-foreground">
          Contact details are shown for each linked platform account. All available sources are
          listed below — not only the platform selected above.
        </p>
      ) : null}
      {hasContact ? (
        <div className="space-y-4">
          {contactSections.map((section) => {
            const sectionTitle =
              section.platform === "profile"
                ? "Creator profile"
                : platformLabel(section.platform);

            return (
              <div
                key={section.accountId}
                className="rounded-xl border border-border bg-muted/10 px-3.5 py-3"
              >
                <p className="mb-2.5 text-[11px] font-semibold text-foreground">
                  {sectionTitle}
                  {section.handle ? (
                    <span className="font-normal text-muted-foreground"> · @{section.handle}</span>
                  ) : null}
                </p>
                <ContactFieldsGroup contact={section.contact} />
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <span className="inline-flex size-10 items-center justify-center rounded-full bg-muted/60 text-muted-foreground">
            <PhoneIcon className="size-4" aria-hidden />
          </span>
          <p className="max-w-xs text-[12px] text-muted-foreground">
            No contact information yet
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {canEnrich ? (
              <RefreshCreatorMenu
                influencerId={identityCreator.influencer_id!}
                unifiedId={identityCreator.unified_id}
                enrichmentStatus={enrichmentStatus}
                size="sm"
                variant="outline"
                platforms={identityCreator.platforms}
                onStatusChange={onEnrichmentStatusChange}
                onCreatorUpdated={onCreatorUpdated}
              />
            ) : null}
            {canEdit ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5"
                onClick={onEditContact}
              >
                <PlusIcon className="size-3.5" aria-hidden />
                Add contact details
              </Button>
            ) : null}
          </div>
        </div>
      )}
    </DetailSection>
  );
}

function CreatorAveragePriceCard({
  creator,
  onEdit,
}: {
  creator: UnifiedCreatorResult;
  onEdit: () => void;
}) {
  const rate = parseRateCard(creator.rate_card);
  const hasRate = rate.base_rate != null && !Number.isNaN(rate.base_rate);

  return (
    <div className="rounded-lg border border-border/60 bg-muted/10 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Average price per content
          </p>
          <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
            {hasRate ? formatPricing(creator.rate_card) : "—"}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Vendor rate card · used when quotation averages are unavailable
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 gap-1.5 px-2.5 text-[11px]"
          onClick={onEdit}
        >
          {hasRate ? (
            <PencilIcon className="size-3" aria-hidden />
          ) : (
            <PlusIcon className="size-3" aria-hidden />
          )}
          {hasRate ? "Edit" : "Add"}
        </Button>
      </div>
    </div>
  );
}

function ConfidencePanel({
  displayCreator,
  history,
  loading,
  latestFollowers,
}: {
  displayCreator: UnifiedCreatorResult;
  history: CreatorHistoricalMetrics | null;
  loading: boolean;
  latestFollowers: number | null;
}) {
  return (
    <>
      <DetailSection>
        <SectionTitle icon={<ShieldCheckIcon className="size-3" />}>
          Confidence & authenticity
        </SectionTitle>
        <ConfidenceRows displayCreator={displayCreator} />
      </DetailSection>
      <DetailSection>
        <SectionTitle icon={<TrendingUpIcon className="size-3" />}>Historical metrics</SectionTitle>
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-5 text-[12px] text-muted-foreground">
            <Loader2Icon className="size-4 animate-spin" />
            Loading historical snapshots…
          </div>
        ) : history && history.followers.length > 0 ? (
          <div className="py-1 text-[12px] text-muted-foreground">
            <p className="text-foreground">
              {history.followers.length} follower snapshot
              {history.followers.length === 1 ? "" : "s"} recorded
            </p>
            {latestFollowers != null ? (
              <p className="mt-1">Latest: {latestFollowers.toLocaleString()} followers</p>
            ) : null}
            <p className="mt-2 italic text-muted-foreground/80">
              Chart visualization — Phase 2 placeholder
            </p>
          </div>
        ) : (
          <p className="py-5 text-center text-[12px] text-muted-foreground">
            No historical snapshots yet. Enrichment worker will populate trends.
          </p>
        )}
      </DetailSection>
    </>
  );
}

function ConfidenceRows({ displayCreator }: { displayCreator: UnifiedCreatorResult }) {
  return (
    <div>
      <div className="flex items-center justify-between border-b border-border py-2 text-xs">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          Authenticity
        </span>
        <span className="font-semibold text-foreground">
          {displayCreator.authenticity_score != null ? displayCreator.authenticity_score : "—"}
        </span>
      </div>
      <div className="flex items-center justify-between border-b border-border py-2 text-xs">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          Source confidence
        </span>
        <span className="font-semibold text-foreground">
          {Math.round(displayCreator.source_confidence)}%
        </span>
      </div>
      <div className="flex items-center justify-between border-b border-border py-2 text-xs">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          Verification
        </span>
        <span
          className={cn(
            "font-semibold",
            displayCreator.is_platform_verified
              ? "inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400"
              : "text-muted-foreground"
          )}
        >
          {displayCreator.is_platform_verified ? (
            <>
              <BadgeCheckIcon className="size-3.5" />
              Verified
            </>
          ) : (
            "Unverified"
          )}
        </span>
      </div>
      {(() => {
        const storedCategories = resolveDiscoveryCreatorDisplayCategories(displayCreator);
        if (storedCategories.length === 0) return null;
        return (
        <div className="flex items-start justify-between gap-4 py-2">
          <span className="pt-0.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Categories
          </span>
          <div className="flex flex-wrap justify-end gap-1">
            {takeDiscoveryCategoryChips(storedCategories, 5).map((category) => (
              <span
                key={category}
                className="inline-flex h-5 items-center rounded-full bg-blue-50 px-2 text-[10px] font-semibold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300"
              >
                {category}
              </span>
            ))}
          </div>
        </div>
        );
      })()}
    </div>
  );
}

const SIMILAR_CREATORS_RAIL_LIMIT = 8;
const SIMILAR_CREATORS_MAXIMIZE_LIMIT = 24;

/** Coarse similarity bands — the scorer only distinguishes a few tiers, not a ranked list. */
function similarityMatchBand(score: number): { key: string; label: string } {
  if (score >= 80) return { key: "strong", label: "Strong match" };
  if (score >= 60) return { key: "good", label: "Good match" };
  return { key: "possible", label: "Possible match" };
}

function groupSimilarByBand(
  similar: Array<UnifiedCreatorResult & { similarity_score: number }>
): Array<{ key: string; label: string; items: Array<UnifiedCreatorResult & { similarity_score: number }> }> {
  const order = ["strong", "good", "possible"] as const;
  const buckets = new Map<string, Array<UnifiedCreatorResult & { similarity_score: number }>>();
  for (const item of similar) {
    const band = similarityMatchBand(item.similarity_score);
    const list = buckets.get(band.key) ?? [];
    list.push(item);
    buckets.set(band.key, list);
  }
  // Within a band, alphabetical — never score order (scores are identical within a tier).
  for (const list of buckets.values()) {
    list.sort((a, b) => a.display_name.localeCompare(b.display_name, undefined, { sensitivity: "base" }));
  }
  return order
    .filter((key) => (buckets.get(key)?.length ?? 0) > 0)
    .map((key) => {
      const label =
        key === "strong" ? "Strong match" : key === "good" ? "Good match" : "Possible match";
      return {
        key,
        label,
        items: buckets.get(key)!,
      };
    });
}

function SimilarCreatorsList({
  similar,
  loading,
  compact = false,
  className,
  renderAction,
}: {
  renderAction: (item: UnifiedCreatorResult, content: ReactNode) => ReactNode;
  similar: Array<UnifiedCreatorResult & { similarity_score: number }>;
  loading: boolean;
  compact?: boolean;
  className?: string;
}) {
  if (loading) {
    return (
      <div className={cn("creator-detail-sheet-similar-stack", className)}>
        <div className="flex items-center gap-2 py-4 text-[12px] text-muted-foreground">
          <Loader2Icon className="size-4 animate-spin" />
          Finding similar creators…
        </div>
      </div>
    );
  }

  if (similar.length === 0) {
    return (
      <div className={cn("creator-detail-sheet-similar-stack", className)}>
        <div className="discovery-creator-details-hover-card creator-detail-sheet-similar-empty">
          <p className="discovery-creator-details-hover-card__collabs text-center">
            No similar creators found.
          </p>
        </div>
      </div>
    );
  }

  const groups = groupSimilarByBand(similar);

  return (
    <div
      className={cn(
        "creator-detail-sheet-similar-stack",
        compact && "creator-detail-sheet-similar-stack--compact",
        className
      )}
    >
      {groups.map((group) => (
        <div key={group.key} className="space-y-2">
          <p className="px-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
            {group.label}
            <span className="font-semibold normal-case tracking-normal text-muted-foreground/80">
              {" "}
              ×{group.items.length}
            </span>
          </p>
          {group.items.map((item) => {
            const vm = buildDiscoveryCreatorViewModel(item);
            const handle = item.platforms[0]?.handle?.replace(/^@/, "") ?? null;
            const secondaryLine = handle ? `@${handle}` : group.label;

            return <div key={item.unified_id}>{renderAction(item, (
              <CreatorDetailsSummaryCard
                key={item.unified_id}
                displayName={item.display_name}
                avatarUrl={vm.avatarUrl}
                profileUrl={vm.profileUrl}
                thinkwayStarLabel={formatThinkwayStarLabel(item.eci_investment_score)}
                secondaryLine={secondaryLine}
                statusLabel={formatCreatorRecencyLabel(item.last_enriched_at, item.updated_at)}
                size={compact ? "rail" : "compact"}
              />
            ))}</div>;
          })}
        </div>
      ))}
    </div>
  );
}

function SimilarCreatorsMaximizeDialog({
  open,
  onOpenChange,
  renderAction,
  creatorName,
  similar,
  loading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  renderAction: (item: UnifiedCreatorResult, content: ReactNode) => ReactNode;
  creatorName: string;
  similar: Array<UnifiedCreatorResult & { similarity_score: number }>;
  loading: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="z-[120] flex max-h-[min(88vh,860px)] max-w-[min(920px,calc(100vw-2rem))] flex-col gap-4 overflow-hidden"
        overlayClassName="z-[120]"
        style={{ zIndex: 120 }}
      >
        <DialogHeader>
          <DialogTitle>Similar creators</DialogTitle>
          <DialogDescription>
            Alternatives similar to {creatorName}. Scroll to review the full list.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
          {loading ? (
            <div className="flex items-center gap-2 py-10 text-[12px] text-muted-foreground">
              <Loader2Icon className="size-4 animate-spin" />
              Loading more similar creators…
            </div>
          ) : similar.length === 0 ? (
            <p className="py-10 text-center text-[12px] text-muted-foreground">
              No similar creators found.
            </p>
          ) : (
            <div className="space-y-5">
              {groupSimilarByBand(similar).map((group) => (
                <div key={group.key} className="space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                    {group.label}
                    <span className="font-semibold normal-case tracking-normal text-muted-foreground/80">
                      {" "}
                      ×{group.items.length}
                    </span>
                  </p>
                  <div className="creator-detail-sheet-similar-maximize-grid">
                    {group.items.map((item) => {
                      const vm = buildDiscoveryCreatorViewModel(item);
                      const handle = item.platforms[0]?.handle?.replace(/^@/, "") ?? null;
                      return <div key={item.unified_id}>{renderAction(item, (
                        <CreatorDetailsSummaryCard
                          key={item.unified_id}
                          displayName={item.display_name}
                          avatarUrl={vm.avatarUrl}
                          profileUrl={vm.profileUrl}
                          thinkwayStarLabel={formatThinkwayStarLabel(item.eci_investment_score)}
                          secondaryLine={handle ? `@${handle}` : group.label}
                          statusLabel={formatCreatorRecencyLabel(
                            item.last_enriched_at,
                            item.updated_at
                          )}
                          size="compact"
                        />
                      ))}</div>;
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

type LoadedDetail = {
  unifiedId: string;
  history: CreatorHistoricalMetrics | null;
  quotationPriceReference: CreatorQuotationPriceReference | null;
};

export function CreatorDetailSheet({
  creator,
  open,
  similarTarget,
  workspaceReference,
  workspaceLabel,
  contextTabLabel = "Campaign",
  contextFooter,
  bankSlot,
  stackDepth = 0,
  onOpenChange,
  onAssign,
  onCreatorUpdated,
  campaignHeaderId,
  preserveOpenOnCreatorRows = true,
  presentation = "sheet",
  contextSlot,
  assignLabel = "Assign to line",
  pendingIdentity = null,
  coreDetailLoaded = false,
  includeSavedAnalytics = false,
}: Props) {
  const router = useRouter();
  const [childCreator, setChildCreator] = useState<UnifiedCreatorResult | null>(null);
  const [similarMenuOpen, setSimilarMenuOpen] = useState(false);
  const [addSimilarCreator, setAddSimilarCreator] = useState<UnifiedCreatorResult | null>(null);
  const [similarLists, setSimilarLists] = useState<Array<{id: string; name: string}>>([]);
  const [addingSimilar, setAddingSimilar] = useState(false);
  useEffect(() => { if (!open) { setChildCreator(null); setAddSimilarCreator(null); } }, [open]);
  const isDiscoveryPack = presentation === "discoveryPack";
  const [detail, setDetail] = useState<LoadedDetail | null>(null);
  const [baseCreator, setBaseCreator] = useState<UnifiedCreatorResult | null>(creator);
  const creatorUpdateRevisionRef = useRef(0);
  const latestCreatorRef = useRef(baseCreator);
  latestCreatorRef.current = baseCreator;
  const activeIdentityRef = useRef(creator);
  activeIdentityRef.current = open ? creator : null;
  useEffect(() => () => { activeIdentityRef.current = null; }, []);
  const [selectedPlatformAccountId, setSelectedPlatformAccountId] = useState<string | null>(
    creator?.default_metrics_platform_account_id ?? creator?.platforms[0]?.id ?? null
  );
  const [enrichmentStatus, setEnrichmentStatus] = useState<CreatorEnrichmentStatus>("never");
  const [activeTab, setActiveTab] = useState<DetailTab>("overview");
  const [addPlatformOpen, setAddPlatformOpen] = useState(false);
  const [deletePlatformOpen, setDeletePlatformOpen] = useState(false);
  const [platformToDelete, setPlatformToDelete] = useState<UnifiedCreatorPlatform | null>(null);
  const deletePlatformResetTimeoutRef = useRef<number | null>(null);
  const detailFetchGenerationRef = useRef(0);
  const [editContactOpen, setEditContactOpen] = useState(false);
  const [editAveragePriceOpen, setEditAveragePriceOpen] = useState(false);
  const [editProfileUrlOpen, setEditProfileUrlOpen] = useState(false);
  const [combineCreatorsOpen, setCombineCreatorsOpen] = useState(false);
  const [prCategoryBusy, setPrCategoryBusy] = useState(false);
  const [categoriesBusy, setCategoriesBusy] = useState(false);
  const [countryBusy, setCountryBusy] = useState(false);
  const [similar, setSimilar] = useState<Array<UnifiedCreatorResult & { similarity_score: number }>>(
    []
  );
  const [similarLoading, setSimilarLoading] = useState(false);
  const [similarMaximizedOpen, setSimilarMaximizedOpen] = useState(false);
  const [maximizedSimilar, setMaximizedSimilar] = useState<Array<
    UnifiedCreatorResult & { similarity_score: number }
  > | null>(null);
  const [maximizedSimilarLoading, setMaximizedSimilarLoading] = useState(false);
  /** True while ECI overlay is in flight — identity shell stays instant. */
  const [eciLoading, setEciLoading] = useState(false);
  const [eciLoadingSkipped, setEciLoadingSkipped] = useState(false);

  useEffect(() => {
    if (!open || !creator) return;
    setBaseCreator(creator);
    setSelectedPlatformAccountId(
      creator.default_metrics_platform_account_id ?? creator.platforms[0]?.id ?? null
    );
    setEnrichmentStatus(resolveCreatorEnrichmentStatus(creator.enrichment_status));
    setSimilarMaximizedOpen(false);
    setMaximizedSimilar(null);
  }, [open, creator?.unified_id]);

  useEffect(() => {
    return () => {
      if (deletePlatformResetTimeoutRef.current != null) {
        window.clearTimeout(deletePlatformResetTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) {
      setActiveTab("overview");
    }
  }, [open]);

  useEffect(() => {
    if (!open || !creator) return;
    const unifiedId = creator.unified_id;
    const influencerId = creator.influencer_id;
    const fetchGeneration = detailFetchGenerationRef.current + 1;
    const updateRevision = creatorUpdateRevisionRef.current;
    detailFetchGenerationRef.current = fetchGeneration;
    let active = true;
    // Instant shell: keep list-row identity; clear only progressive panels.
    setDetail(null);
    setSimilar([]);
    setSimilarLoading(false);
    setEciLoading(true);
    setEciLoadingSkipped(false);

    const sessionTimer = startLoadTimer("creator-detail.sheet.session");
    let raf1 = 0;
    let raf2 = 0;

    /**
     * Progressive Creator Detail (post-paint):
     * FMP — list-row: image, name, handle, followers, country, categories, recommendation
     * Phase 1 — core DNA refresh
     * Phase 2 — ECI / Investment / Audience overlay
     * Phase 3 — History, quotation, Similar
     */
    const startProgressiveIntel = () => {
      if (!active || detailFetchGenerationRef.current !== fetchGeneration) return;

      void (async () => {
        const phase1 = startLoadTimer("creator-detail.sheet.phase1-core");
        const coreCreator = coreDetailLoaded ? creator : await loadCreatorCardProfile(unifiedId, includeSavedAnalytics ? "discovery" : undefined);
        phase1.end({ ok: Boolean(coreCreator) });
        if (!active || detailFetchGenerationRef.current !== fetchGeneration) return;

        const seed = coreCreator ?? creator;
        if (creatorUpdateRevisionRef.current === updateRevision) setBaseCreator(seed);
        setSelectedPlatformAccountId((current) => {
          if (current && seed.platforms.some((p) => p.id === current)) return current;
          return (
            seed.default_metrics_platform_account_id ?? seed.platforms[0]?.id ?? null
          );
        });

        const phase2 = startLoadTimer("creator-detail.sheet.phase2-eci");
        const eciPromise = loadCreatorCardPart(unifiedId, "investment", () => fetch(`/api/creators/${encodeURIComponent(unifiedId)}/investment`, { cache: "no-store" })
          .then(async response => {
            if (!response.ok) throw new Error("Investment unavailable");
            return response.json() as Promise<Pick<UnifiedCreatorResult, "eci_investment_score" | "eci_investment_recommendation">>;
          })).then((withEci) => {
          phase2.end({
            ok: Boolean(withEci),
            hasScore: withEci?.eci_investment_score != null,
          });
          if (!active || detailFetchGenerationRef.current !== fetchGeneration) return;
          setBaseCreator(current => current && sameCreatorIdentity(current, seed) ? { ...current, ...withEci } : current);
          setEciLoading(false);
        }).catch(() => {
          if (active && detailFetchGenerationRef.current === fetchGeneration) setEciLoading(false);
        });

        const phase3 = startLoadTimer("creator-detail.sheet.phase3-panels");
        const panelsPromise = Promise.all([
          loadCreatorCardPart(unifiedId, "history", () => getCreatorHistoricalMetricsAction(unifiedId)),
          influencerId
            ? loadCreatorCardPart(unifiedId, "quote-price", () => getInfluencerQuotationPriceReferenceAction(influencerId).then(res =>
                res.ok ? { reference: res.data?.reference ?? null } : null
              )).then(result => result?.reference ?? null)
            : Promise.resolve(null),
        ]).then(([hist, quotationPriceReference]) => {
          phase3.end({
            historyPoints: hist?.followers?.length ?? 0,
            hasQuotation: quotationPriceReference != null,
          });
          if (!active || detailFetchGenerationRef.current !== fetchGeneration) return;
          setDetail({ unifiedId, history: hist, quotationPriceReference });
        });

        setSimilarLoading(true);
        void loadCreatorCardPart(unifiedId, "similar", () => getSimilarCreatorsAction(unifiedId, SIMILAR_CREATORS_RAIL_LIMIT))
          .then((sim) => {
            if (!active || detailFetchGenerationRef.current !== fetchGeneration) return;
            setSimilar(sim);
          })
          .catch(() => {
            if (!active || detailFetchGenerationRef.current !== fetchGeneration) return;
            setSimilar([]);
          })
          .finally(() => {
            if (!active || detailFetchGenerationRef.current !== fetchGeneration) return;
            setSimilarLoading(false);
          });

        await Promise.all([eciPromise, panelsPromise]);
        if (!active || detailFetchGenerationRef.current !== fetchGeneration) return;
        setEciLoading(false);
        sessionTimer.end({ unifiedId });
      })().catch(() => {
        if (active && detailFetchGenerationRef.current === fetchGeneration) {
          setEciLoading(false);
          setSimilarLoading(false);
        }
      });
    };

    // Two rAFs: let the drawer paint the list-row shell first.
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(startProgressiveIntel);
    });

    return () => {
      active = false;
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [open, creator?.unified_id, includeSavedAnalytics]);

  const activeCreator =
    creator && baseCreator?.unified_id === creator.unified_id
      ? baseCreator
      : (creator ?? baseCreator);
  if (!open) return null;
  if (!activeCreator) {
    // The canonical shell, opened immediately. Only the identity the caller
    // already had is shown; every metric slot stays empty until the record
    // loads. `discoveryPack` only — the legacy sheet has no such shell, and its
    // callers all pass a resolved creator.
    if (!pendingIdentity || !isDiscoveryPack) return null;
    return (
      <DiscoverySuiteCreatorProfile
        open
        title={`${pendingIdentity.displayName} profile`}
        displayName={pendingIdentity.displayName}
        handleLabel={pendingIdentity.handle ?? null}
        avatarUrl={pendingIdentity.avatarUrl ?? null}
        profileUrl={pendingIdentity.profileUrl ?? null}
        flagCode={pendingIdentity.countryLabel ?? null}
        metaLine="Loading creator profile…"
        investmentScore={null}
        investmentLabel="Investment intelligence"
        investmentSubline="Loading…"
        eciLoading
        onSkipEciLoading={() => undefined}
        platforms={[]}
        onSelectPlatform={() => undefined}
        onAddPlatform={() => undefined}
        tierLabel={null}
        kvRows={[]}
        contextLabel={pendingIdentity.platform ?? "Creator"}
        workspaceLabel={workspaceLabel}
        headerActions={null}
        tabs={null}
        body={
          <p className="tw-miss" role="status">
            Loading creator profile…
          </p>
        }
        similar={[]}
        similarLoading
        onClose={() => onOpenChange(false)}
        blockDismiss={false}
      />
    );
  }

  const displayCreator = projectCreatorPlatformView(activeCreator, selectedPlatformAccountId);
  const identityCreator = activeCreator;
  const bankPanel = activeTab === "bank" && identityCreator.influencer_id ? (
    bankSlot ?? <CreatorBankSummary key={identityCreator.influencer_id} creatorId={identityCreator.influencer_id} />
  ) : null;
  const platforms = sortPlatformsStable(identityCreator.platforms);
  const selectedPlatform =
    platforms.find((p) => p.id === selectedPlatformAccountId) ?? platforms[0] ?? null;
  const selectedMetadata = (selectedPlatform?.metadata ?? null) as Record<string, unknown> | null;
  const metadataReelsPlays =
    typeof selectedMetadata?.avg_reels_plays === "number" ? selectedMetadata.avg_reels_plays : null;
  const engagementMetricBundle = resolveCreatorEngagementMetricBundle({
    publications: displayCreator.recent_publications,
    avgLikes: displayCreator.metrics.avg_likes.value,
    avgComments: displayCreator.metrics.avg_comments.value,
    reelsViewsAvg: metadataReelsPlays,
  });
  const avgEngagementsMetric: MetricWithConfidence = {
    value: engagementMetricBundle.avgEngagements,
    confidence:
      engagementMetricBundle.avgEngagements != null
        ? displayCreator.metrics.avg_likes.confidence
        : "estimated",
  };
  const avgLikesMetric: MetricWithConfidence = {
    value: selectedPlatform?.preferred_metrics?.avg_likes ? displayCreator.metrics.avg_likes.value : engagementMetricBundle.avgLikes,
    confidence: displayCreator.metrics.avg_likes.confidence,
  };
  const avgReelsPlaysMetric: MetricWithConfidence = {
    value: selectedPlatform?.preferred_metrics?.avg_reels_plays ? metadataReelsPlays : engagementMetricBundle.avgReelsPlays,
    confidence:
      engagementMetricBundle.avgReelsPlays != null
        ? displayCreator.metrics.avg_views.confidence
        : "estimated",
  };

  const matchedDetail = detail?.unifiedId === identityCreator.unified_id ? detail : null;
  const loading = matchedDetail == null;
  const history = matchedDetail?.history ?? null;
  const quotationPriceReference = matchedDetail?.quotationPriceReference ?? null;

  const primary = selectedPlatform;
  const handle = selectedPlatform?.handle ? `@${selectedPlatform.handle.replace(/^@/, "")}` : null;
  const hasContact = creatorHasAnyContact(identityCreator);
  const profileUrl = selectedPlatform
    ? resolvePrimaryProfileUrl([selectedPlatform])
    : resolvePrimaryProfileUrl(platforms);
  const platformName = primary ? platformLabel(primary.platform) : null;
  const canAssign = isAssignableCreator(identityCreator) && Boolean(onAssign);
  const latestFollowers = history?.followers.at(-1)?.value ?? null;
  const displayCategories = resolveDiscoveryCreatorDisplayCategories(displayCreator);
  const brandCategory =
    displayCategories[0] ??
    displayCreator.ai_niche ??
    displayCreator.ai_category ??
    "No niche tagged";
  const investmentScore =
    displayCreator.eci_investment_score != null &&
    Number.isFinite(displayCreator.eci_investment_score)
      ? Math.min(100, Math.max(0, Math.round(displayCreator.eci_investment_score)))
      : null;
  const investmentRecommendation =
    displayCreator.eci_investment_recommendation?.trim() || null;
  const brandFitWidth =
    investmentScore != null
      ? `${Math.max(8, Math.round((investmentScore / 100) * 32))}px`
      : "32px";

  function handleCreatorUpdated(
    next: UnifiedCreatorResult,
    options?: CreatorDetailSheetUpdateMeta,
    preserveEnrichment = false
  ) {
    if (!sameCreatorIdentity(activeIdentityRef.current, next)) {
      return;
    }
    // A slower initial detail/ECI request must not overwrite a completed refresh.
    creatorUpdateRevisionRef.current += 1;
    invalidateCreatorCard(next.unified_id);
    if (next.influencer_id) invalidateCreatorCard(next.influencer_id);
    if (options?.removedUnifiedId) invalidateCreatorCard(options.removedUnifiedId);
    const previous = baseCreator ?? creator;
    latestCreatorRef.current = next;
    setBaseCreator(next);
    if (!preserveEnrichment) setEnrichmentStatus(resolveCreatorEnrichmentStatus(next.enrichment_status));

    if (
      !options?.forceListSync &&
      !options?.removedUnifiedId &&
      previous &&
      creatorListRowEquivalent(previous, next)
    ) {
      return;
    }

    onCreatorUpdated?.(next, options);
  }

  async function handleCategoriesChange(categories: string[]) {
    if (!identityCreator.influencer_id || categoriesBusy) return false;
    setCategoriesBusy(true);
    try {
      const result = await updateCreatorCategoriesAction({ influencerId: identityCreator.influencer_id, unifiedId: identityCreator.unified_id, categories });
      if (!result.ok) { toast.error(result.message); return false; }
      if (result.creator && sameCreatorIdentity(activeIdentityRef.current, result.creator)) {
        const { categories, browse_category_tags, categories_manual } = result.creator;
        const current = latestCreatorRef.current;
        if (current) handleCreatorUpdated({ ...current, categories, browse_category_tags, categories_manual }, { forceListSync: true }, true);
      }
      toast.success(result.message);
      return true;
    } catch {
      toast.error("Categories could not be saved. Please try again.");
      return false;
    }
    finally { setCategoriesBusy(false); }
  }

  async function handleCountryChange(country: string) {
    if (!identityCreator.influencer_id || countryBusy) return;
    setCountryBusy(true);
    try {
      const result = await updateCreatorCountryAction({ influencerId: identityCreator.influencer_id, unifiedId: identityCreator.unified_id, country });
      if (!result.ok) { toast.error(result.message); return; }
      if (result.creator && sameCreatorIdentity(activeIdentityRef.current, result.creator)) {
        const { country_code, country_codes, estimated_country, city } = result.creator;
        const current = latestCreatorRef.current;
        if (current) handleCreatorUpdated({ ...current, country_code, country_codes, estimated_country, city }, { forceListSync: true }, true);
      }
      toast.success(result.message);
    } catch { toast.error("Country could not be saved. Please try again."); }
    finally { setCountryBusy(false); }
  }

  async function handleTogglePrCategory(enabled: boolean) {
    const influencerId = identityCreator.influencer_id;
    if (!influencerId || prCategoryBusy) return;
    const previous = identityCreator;
    const optimistic: UnifiedCreatorResult = {
      ...previous,
      categories: withPrCategoryToggled(previous.categories, enabled),
      browse_category_tags: withPrCategoryToggled(previous.browse_category_tags, enabled),
    };
    setPrCategoryBusy(true);
    // Update pack + search Category column immediately (list equivalence now includes tags).
    handleCreatorUpdated(optimistic, { forceListSync: true });
    try {
      const result = await updateCreatorPrCategoryAction({
        influencerId,
        unifiedId: identityCreator.unified_id,
        enabled,
      });
      if (!result.ok) {
        toast.error(result.message);
        handleCreatorUpdated(previous, { forceListSync: true });
        return;
      }
      toast.success(result.message);
      if (result.creator) {
        handleCreatorUpdated(result.creator, { forceListSync: true });
      }
    } finally {
      setPrCategoryBusy(false);
    }
  }

  function preventOutsideDismiss(event: { target: EventTarget | null; preventDefault: () => void }) {
    if (
      shouldPreventCreatorDetailSheetOutsideDismiss(event.target, {
        preserveOnCreatorRows: preserveOpenOnCreatorRows,
      })
    ) {
      event.preventDefault();
    }
  }

  const nestedDialogOpen =
    Boolean(childCreator) || Boolean(addSimilarCreator) || similarMenuOpen ||
    addPlatformOpen ||
    editContactOpen ||
    editAveragePriceOpen ||
    editProfileUrlOpen ||
    combineCreatorsOpen ||
    deletePlatformOpen ||
    similarMaximizedOpen;
  const canEditProfileUrl = Boolean(identityCreator.influencer_id && selectedPlatform);
  const canCombineCreators = Boolean(identityCreator.influencer_id);

  function openSimilarCreatorsMaximize() {
    setSimilarMaximizedOpen(true);
    const unifiedId = identityCreator.unified_id;
    setMaximizedSimilarLoading(true);
    void getSimilarCreatorsAction(unifiedId, SIMILAR_CREATORS_MAXIMIZE_LIMIT).then((results) => {
      if (identityCreator.unified_id !== unifiedId) return;
      setMaximizedSimilar(results);
      setMaximizedSimilarLoading(false);
    });
  }


  const engagementValue = displayCreator.metrics.engagement_rate.value;
  const engagementLabel =
    engagementValue != null && Number.isFinite(engagementValue)
      ? `${engagementValue.toFixed(2)}%`
      : "—";
  const avgPlaysLabel =
    avgReelsPlaysMetric.value != null ? AB(avgReelsPlaysMetric.value) : "—";
  const rate = parseRateCard(identityCreator.rate_card);
  const quoteRefLabel = formatDiscoveryPackQuoteReference({
    amount: quotationPriceReference?.avg_cost ?? rate.base_rate ?? null,
    currency:
      quotationPriceReference?.avg_cost_currency ??
      rate.currency ??
      identityCreator.suggested_currency ??
      "EGP",
  });
  const packVm = buildDiscoveryCreatorViewModel(identityCreator);
  const packFlagCodes = resolveCreatorCountryCodes({
    country_codes: identityCreator.country_codes,
    country_code: identityCreator.country_code,
    estimated_country: identityCreator.estimated_country,
    platformAudienceCountries: identityCreator.country_code ? [] : identityCreator.platforms.map((p) => p.audience_country),
  });
  const followersForTier =
    resolveCreatorFollowersCount(identityCreator) ?? selectedPlatform?.follower_count ?? 0;
  const packTier =
    normalizeInfluencerTier(identityCreator.role) ?? getInfluencerTier(followersForTier);
  const packInvestmentLabel =
    investmentRecommendation ?? (investmentScore != null ? "Scored" : "—");
  const packMeta = buildDiscoveryPackCreatorMeta({
    creator: identityCreator,
    platformName: selectedPlatform ? platformLabel(selectedPlatform.platform) : null,
    metricsLastSyncedAt: selectedPlatform?.metrics_last_synced_at ?? selectedPlatform?.last_synced_at ?? null,
  });
  const packInvestmentSubline =
    investmentScore != null
      ? `Source confidence ${Math.round(displayCreator.source_confidence)}%`
      : null;

  const detailTabPanels = (
    <>
            <TabsContent value="overview" className="mt-0 outline-none">
              <div className="min-w-0">
                  {contextSlot ? <DetailSection>{contextSlot}</DetailSection> : null}
                  <DetailSection>
                    <div className="creator-detail-sheet-highlight-grid">
                      <div className="creator-detail-sheet-highlight-card creator-detail-sheet-highlight-card--score">
                        <p className="creator-detail-sheet-highlight-card__label">Investment score</p>
                        <p className="creator-detail-sheet-highlight-card__value">
                          {investmentScore != null ? (
                            investmentScore
                          ) : eciLoading && !eciLoadingSkipped ? (
                            <Loader2Icon className="size-5 animate-spin text-muted-foreground" />
                          ) : (
                            "—"
                          )}
                        </p>
                        <p className="creator-detail-sheet-highlight-card__meta">
                          {investmentRecommendation ??
                            (eciLoading && !eciLoadingSkipped
                              ? "Loading Enterprise Creator Intelligence…"
                              : `Source confidence ${Math.round(displayCreator.source_confidence)}%`)}
                        </p>
                        {eciLoading && !eciLoadingSkipped ? (
                          <div
                            className="creator-detail-sheet-eci-loading"
                            role="status"
                            aria-live="polite"
                          >
                            <Loader2Icon className="size-3.5 animate-spin" aria-hidden />
                            <span>Loading Enterprise Creator Intelligence</span>
                            <button
                              type="button"
                              className="creator-detail-sheet-eci-loading__skip"
                              onClick={() => setEciLoadingSkipped(true)}
                            >
                              Skip
                            </button>
                          </div>
                        ) : null}
                      </div>
                      <div className="creator-detail-sheet-highlight-card">
                        <p className="creator-detail-sheet-highlight-card__label">Category</p>
                        <div
                          className="creator-detail-sheet-highlight-card__bar"
                          style={{ width: brandFitWidth }}
                        />
                        <p className="creator-detail-sheet-highlight-card__category">{brandCategory}</p>
                        {investmentScore != null ? (
                          <p className="creator-detail-sheet-highlight-card__meta">
                            Investment {investmentScore}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </DetailSection>

                  {formatCreatorCountryLabels(identityCreator) !== "—" ? (
                    <DetailSection>
                      <SectionTitle icon={<UsersIcon className="size-3" />}>
                        Location
                      </SectionTitle>
                      <CreatorCountriesDisplay creator={identityCreator} variant="stacked" />
                    </DetailSection>
                  ) : null}

                  {identityCreator.influencer_id ? (
                    <DetailSection>
                      <SectionTitle icon={<DollarSignIcon className="size-3" />}>
                        Pricing
                      </SectionTitle>
                      <div className="space-y-3">
                        <CreatorAveragePriceCard
                          creator={identityCreator}
                          onEdit={() => setEditAveragePriceOpen(true)}
                        />
                        <CreatorQuotationPriceReferencePanel
                          reference={quotationPriceReference}
                          loading={loading && quotationPriceReference == null}
                          compact
                        />
                      </div>
                    </DetailSection>
                  ) : null}

                  {(displayCreator.bio ||
                    (displayCreator.hashtags?.length ?? 0) > 0 ||
                    (displayCreator.mentions?.length ?? 0) > 0) && (
                    <DetailSection>
                      <SectionTitle icon={<TextQuoteIcon className="size-3" />}>Profile</SectionTitle>
                      {displayCreator.bio ? (
                        <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-foreground">
                          {displayCreator.bio}
                        </p>
                      ) : null}
                      {(displayCreator.hashtags?.length ?? 0) > 0 ||
                      (displayCreator.mentions?.length ?? 0) > 0 ? (
                        <div
                          className={cn(
                            "grid grid-cols-1 gap-3.5",
                            displayCreator.bio ? "mt-3.5" : undefined
                          )}
                        >
                          {(displayCreator.hashtags?.length ?? 0) > 0 ? (
                            <div>
                              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.05em] text-muted-foreground">
                                Hashtags
                              </p>
                              <ProfileTagChips tags={displayCreator.hashtags ?? []} variant="hashtag" />
                            </div>
                          ) : null}
                          {(displayCreator.mentions?.length ?? 0) > 0 ? (
                            <div>
                              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.05em] text-muted-foreground">
                                Mentions
                              </p>
                              <ProfileTagChips tags={displayCreator.mentions ?? []} variant="mention" />
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </DetailSection>
                  )}

                  {identityCreator.influencer_id || hasContact ? (
                    <DetailSection>
                      <SectionTitle icon={<MailIcon className="size-3" />}>Contact</SectionTitle>
                      <div className="flex flex-wrap items-center gap-3">
                        {hasContact ? (
                          <button
                            type="button"
                            onClick={() => setActiveTab("contact")}
                            className="text-[12px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                          >
                            View contact details →
                          </button>
                        ) : (
                          <p className="text-[12px] text-muted-foreground">No contact details yet</p>
                        )}
                        {identityCreator.influencer_id ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 gap-1.5 px-2.5 text-[11px]"
                            onClick={() => setEditContactOpen(true)}
                          >
                            {hasContact ? (
                              <PencilIcon className="size-3" aria-hidden />
                            ) : (
                              <PlusIcon className="size-3" aria-hidden />
                            )}
                            {hasContact ? "Edit" : "Add contact"}
                          </Button>
                        ) : null}
                      </div>
                    </DetailSection>
                  ) : null}

                  <DetailSection>
                    <SectionTitle icon={<UsersIcon className="size-3" />}>
                      Audience & engagement
                    </SectionTitle>
                    <div className="creator-detail-sheet-kpi-grid">
                      <KpiCard label="Followers" metric={displayCreator.metrics.followers} />
                      <KpiCard
                        label="Engagement"
                        metric={displayCreator.metrics.engagement_rate}
                        suffix="%"
                      />
                      <KpiCard
                        label="Avg. Engagements"
                        metric={avgEngagementsMetric}
                        description={CREATOR_METRIC_DEFINITIONS.avg_engagements}
                      />
                    </div>
                    <div className="creator-detail-sheet-kpi-grid mt-2.5">
                      <KpiCard
                        label="Avg. Likes"
                        metric={avgLikesMetric}
                        description={CREATOR_METRIC_DEFINITIONS.avg_likes}
                      />
                      <KpiCard
                        label="Avg. Reels Plays"
                        metric={avgReelsPlaysMetric}
                        description={CREATOR_METRIC_DEFINITIONS.avg_reels_plays}
                      />
                      <KpiCard
                        label="Posts / week"
                        metric={displayCreator.metrics.posting_frequency_per_week}
                      />
                    </div>
                  </DetailSection>

                  <DetailSection>
                    <SectionTitle
                      icon={<ImageIcon className="size-3" />}
                      action={
                        (displayCreator.recent_publications?.length ?? 0) > 0 ? (
                          <button
                            type="button"
                            onClick={() => setActiveTab("publications")}
                            className="ml-auto text-[10px] font-semibold normal-case tracking-normal text-blue-600 hover:underline dark:text-blue-400"
                          >
                            View all →
                          </button>
                        ) : null
                      }
                    >
                      Recent publications
                    </SectionTitle>
                    <RecentPublicationsGallery
                      publications={displayCreator.recent_publications ?? []}
                      variant="drawer"
                      columns={3}
                      imageHeightClass="h-[100px]"
                      limit={3}
                    />
                  </DetailSection>

                  <DetailSection className="lg:hidden">
                    <SectionTitle
                      icon={<UsersIcon className="size-3" />}
                      action={
                        <button
                          type="button"
                          className="creator-detail-sheet-similar-rail__maximize"
                          aria-label="Maximize similar creators"
                          title="Maximize similar creators"
                          onClick={openSimilarCreatorsMaximize}
                        >
                          <Maximize2Icon className="size-3.5" aria-hidden />
                        </button>
                      }
                    >
                      Similar creators
                    </SectionTitle>
                    <SimilarCreatorsList renderAction={renderSimilarAction} similar={similar} loading={similarLoading} />
                  </DetailSection>

                  <DetailSection>
                    <SectionTitle icon={<ShieldCheckIcon className="size-3" />}>
                      Confidence & authenticity
                    </SectionTitle>
                    <ConfidenceRows displayCreator={displayCreator} />
                  </DetailSection>
                </div>
            </TabsContent>

            <TabsContent value="contact" className="mt-0 outline-none">
              <ContactPanel
                identityCreator={identityCreator}
                platforms={platforms}
                enrichmentStatus={enrichmentStatus}
                onEditContact={() => setEditContactOpen(true)}
                onEnrichmentStatusChange={(status) => { if (sameCreatorIdentity(activeIdentityRef.current, identityCreator)) setEnrichmentStatus(status); }}
                onCreatorUpdated={handleCreatorUpdated}
              />
            </TabsContent>

            <TabsContent value="publications" className="mt-0 outline-none">
              <DetailSection className="border-b-0">
                <SectionTitle icon={<ImageIcon className="size-3" />}>All publications</SectionTitle>
                <RecentPublicationsGallery
                  publications={displayCreator.recent_publications ?? []}
                  variant="drawer"
                  columns={3}
                  imageHeightClass="h-[140px]"
                />
              </DetailSection>
            </TabsContent>

            <TabsContent value="confidence" className="mt-0 outline-none">
              <ConfidencePanel
                displayCreator={displayCreator}
                history={history}
                loading={loading}
                latestFollowers={latestFollowers}
              />
            </TabsContent>

            <TabsContent value="similar" className="mt-0 outline-none">
              <DetailSection className="border-b-0">
                <SectionTitle
                  icon={<UsersIcon className="size-3" />}
                  action={
                    <button
                      type="button"
                      className="creator-detail-sheet-similar-rail__maximize"
                      aria-label="Maximize similar creators"
                      title="Maximize similar creators"
                      onClick={openSimilarCreatorsMaximize}
                    >
                      <Maximize2Icon className="size-3.5" aria-hidden />
                    </button>
                  }
                >
                  Similar creators
                </SectionTitle>
                <SimilarCreatorsList renderAction={renderSimilarAction} similar={similar} loading={similarLoading} />
              </DetailSection>
            </TabsContent>
    </>
  );

  async function addSimilar(item: UnifiedCreatorResult, shortlistIds?: string[]) {
    if (addingSimilar) return;
    if (!similarTarget && !shortlistIds) {
      setAddSimilarCreator(item);
      try {
        const result = await listShortlistsForImport();
        if (result.ok && result.data) setSimilarLists(result.data.shortlists);
        else toast.error(result.message || "Could not load shortlists.");
      } catch { toast.error("Could not load shortlists."); }
      return;
    }
    setAddingSimilar(true);
    try {
      if (similarTarget?.kind === "quotation") {
        const result = await addItemsToQuotation(similarTarget.id, [buildQuotationSeedFromCreator(item)]);
        if (!result.ok) { toast.error(result.message); return; }
        toast.success("Creator added to quotation.");
      } else {
        const result = await addUnifiedCreatorsToShortlists(shortlistIds ?? [similarTarget!.id], [item]);
        if (result.failed) { toast.error(result.firstError ?? "Could not add creator."); return; }
        toast.success(describeAddOutcome(result));
      }
      setAddSimilarCreator(null);
      router.refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not add creator."); }
    finally { setAddingSimilar(false); }
  }
  function renderSimilarAction(item: UnifiedCreatorResult, content: ReactNode) {
    return <SimilarCreatorActions name={item.display_name} target={similarTarget} onMenuChange={setSimilarMenuOpen}
      onDetails={() => { setSimilarMaximizedOpen(false); setChildCreator(item); }}
      onCompare={() => { stashCompareQueue([identityCreator, item]); router.push("/discovery/compare"); }}
      onAdd={() => void addSimilar(item)}>{content}</SimilarCreatorActions>;
  }

  const detailNestedDialogs = (
    <>
      {childCreator && <CreatorDetailSheet creator={childCreator} open={open} onOpenChange={(value) => { if (!value) setChildCreator(null); }}
        presentation="discoveryPack" includeSavedAnalytics={includeSavedAnalytics} stackDepth={stackDepth + 1} similarTarget={similarTarget} onCreatorUpdated={(next, options) => {
          setChildCreator(current => sameCreatorIdentity(current, next) ? next : current);
          if (next.unified_id === identityCreator.unified_id) onCreatorUpdated?.(next, options);
          router.refresh();
        }} />}
      <AddToShortlistDialog open={Boolean(addSimilarCreator)} onOpenChange={(value) => { if (!value) setAddSimilarCreator(null); }}
        creators={addSimilarCreator ? [addSimilarCreator] : []} shortlists={similarLists} onShortlistsChange={setSimilarLists}
        busy={addingSimilar} onConfirm={({shortlistIds}) => { if (addSimilarCreator) void addSimilar(addSimilarCreator, shortlistIds); }} />
      <SimilarCreatorsMaximizeDialog
        renderAction={renderSimilarAction}
        open={similarMaximizedOpen}
        onOpenChange={setSimilarMaximizedOpen}
        creatorName={identityCreator.display_name}
        similar={maximizedSimilar ?? similar}
        loading={maximizedSimilarLoading && maximizedSimilar == null}
      />

      <AddCreatorPlatformDialog
        key={`add-platform:${identityCreator.unified_id}`}
        open={addPlatformOpen}
        onOpenChange={setAddPlatformOpen}
        creatorName={identityCreator.display_name}
        unifiedId={identityCreator.unified_id}
        influencerId={identityCreator.influencer_id}
        discoveredProfileId={identityCreator.discovered_profile_id}
        existingPlatforms={platforms.map((p) => p.platform)}
        onSuccess={(next, platformAccountId) => {
          handleCreatorUpdated(next);
          if (sameCreatorIdentity(activeIdentityRef.current, next)) setSelectedPlatformAccountId(platformAccountId);
        }}
        onEnrichmentStatusChange={(unifiedId, status) => {
          if (activeIdentityRef.current?.unified_id === unifiedId) setEnrichmentStatus(status);
        }}
        onCreatorUpdated={handleCreatorUpdated}
      />

      <EditCreatorContactDialog
        open={editContactOpen}
        onOpenChange={setEditContactOpen}
        creator={identityCreator}
        onSaved={handleCreatorUpdated}
      />

      <EditCreatorProfileUrlDialog
        key={`edit-platform:${identityCreator.unified_id}`}
        open={editProfileUrlOpen}
        onOpenChange={setEditProfileUrlOpen}
        creator={identityCreator}
        platform={selectedPlatform}
        onSaved={handleCreatorUpdated}
        onEnrichmentStatusChange={(unifiedId, status) => {
          if (activeIdentityRef.current?.unified_id === unifiedId) setEnrichmentStatus(status);
        }}
      />

      <CombineCreatorsDialog
        open={combineCreatorsOpen}
        onOpenChange={setCombineCreatorsOpen}
        targetCreator={identityCreator}
        onMerged={(next, meta: CombineCreatorsMergedMeta) =>
          handleCreatorUpdated(next, {
            forceListSync: true,
            removedUnifiedId: meta.removedUnifiedId,
            removedInfluencerId: meta.removedInfluencerId,
          })
        }
      />

      <EditCreatorAveragePriceDialog
        open={editAveragePriceOpen}
        onOpenChange={setEditAveragePriceOpen}
        creator={identityCreator}
        onSaved={handleCreatorUpdated}
      />

      <DeleteCreatorPlatformDialog
        open={deletePlatformOpen}
        onOpenChange={(open) => {
          setDeletePlatformOpen(open);
          if (!open) {
            if (deletePlatformResetTimeoutRef.current != null) {
              window.clearTimeout(deletePlatformResetTimeoutRef.current);
            }
            deletePlatformResetTimeoutRef.current = window.setTimeout(() => {
              setPlatformToDelete(null);
              deletePlatformResetTimeoutRef.current = null;
            }, 200);
          }
        }}
        creator={identityCreator}
        platform={platformToDelete}
        onDeleted={(next, removedPlatformAccountId) => {
          detailFetchGenerationRef.current += 1;
          handleCreatorUpdated(next, { forceListSync: true });
          setSelectedPlatformAccountId((current) => {
            if (current !== removedPlatformAccountId) return current;
            return (
              next.default_metrics_platform_account_id ??
              next.platforms[0]?.id ??
              null
            );
          });
        }}
      />
    </>
  );

  const packSecondaryActions = (
    <>
      {identityCreator.influencer_id ? (
        <RefreshCreatorMenu includeSavedAnalytics={includeSavedAnalytics}
          influencerId={identityCreator.influencer_id}
          unifiedId={identityCreator.unified_id}
          enrichmentStatus={enrichmentStatus}
          size="sm"
          variant="outline"
          className="tw-b sm tw-cp__pack-refresh"
          platforms={platforms}
          selectedPlatformAccountId={selectedPlatform?.id}
          onStatusChange={(status) => { if (sameCreatorIdentity(activeIdentityRef.current, identityCreator)) setEnrichmentStatus(status); }}
          onCreatorUpdated={handleCreatorUpdated}
        />
      ) : (
        <button type="button" className="tw-b sm" disabled>
          Refresh Metrics
        </button>
      )}
      {profileUrl ? (
        <a href={profileUrl} target="_blank" rel="noopener noreferrer" className="tw-b sm cc2-open-platform"
          aria-label={creatorCardV2 ? (platformName ? `View on ${platformName}` : "View profile") : undefined}
          title={creatorCardV2 ? (platformName ? `View on ${platformName}` : "View profile") : undefined}>
          {creatorCardV2 ? <ExternalLinkIcon size={16} aria-hidden /> : (platformName ? `View on ${platformName}` : "View profile")}
        </a>
      ) : null}
    </>
  );

  const packAssignmentButton = canAssign ? (
        <button
          type="button"
          className="tw-b sm"
          onClick={() => onAssign?.(identityCreator)}
        >
          {assignLabel}
        </button>
      ) : null;
  const packHeaderActions = (
    <>
      {creatorCardV2 ? packAssignmentButton : null}
      {creatorCardV2 && profileUrl && <a className="tw-b sm cc2-mobile-platform-link" href={profileUrl} target="_blank" rel="noopener noreferrer">
        <ExternalLinkIcon size={16} aria-hidden /> {platformName ? "View on " + platformName : "View profile"}
      </a>}
      {canEditProfileUrl ? (
        <button type="button" className="tw-b sm" onClick={() => setEditProfileUrlOpen(true)}>
          Edit URL
        </button>
      ) : null}
      {canCombineCreators ? (
        <button type="button" className="tw-b sm" onClick={() => setCombineCreatorsOpen(true)}>
          Combine
        </button>
      ) : null}
      {identityCreator.influencer_id && <RestoreCreatorIdentityButton key={identityCreator.influencer_id} influencerId={identityCreator.influencer_id} onUpdated={handleCreatorUpdated} />}
      {identityCreator.influencer_id && <CreatorMergeHistoryButton key={`history:${identityCreator.influencer_id}`} influencerId={identityCreator.influencer_id} />}
    </>
  );

  if (isDiscoveryPack) {
    return (
      <>
        <Tabs
          value={activeTab === "similar" ? "overview" : activeTab}
          onValueChange={(value) => setActiveTab(value as DetailTab)}
        >
          <DiscoverySuiteCreatorProfile
            open={open}
            title={`${identityCreator.display_name} profile`}
            displayName={identityCreator.display_name}
            verified={identityCreator.is_platform_verified}
            handleLabel={handle}
            avatarUrl={packVm.avatarUrl}
            profileUrl={packVm.profileUrl}
            flagCode={packFlagCodes[0] ?? null}
            meta={packMeta}
            metaLine={`${packMeta.location} · 0 collaborations · 0 with you · ${packMeta.freshness}`}
            investmentScore={investmentScore}
            investmentLabel={packInvestmentLabel}
            investmentSubline={packInvestmentSubline}
            sourceConfidence={investmentScore != null ? Math.round(displayCreator.source_confidence) : undefined}
            eciLoading={eciLoading && !eciLoadingSkipped && investmentScore == null}
            onSkipEciLoading={() => setEciLoadingSkipped(true)}
            platforms={platforms.map((platform) => ({
              id: platform.id,
              label: platformLabel(platform.platform),
              followers: platform.follower_count,
              selected: platform.id === (selectedPlatform?.id ?? selectedPlatformAccountId),
            }))}
            onSelectPlatform={setSelectedPlatformAccountId}
            onRemovePlatform={identityCreator.influencer_id ? (id) => {
              const platform = platforms.find((item) => item.id === id);
              if (!platform || platforms.length < 2) return;
              setPlatformToDelete(platform);
              setDeletePlatformOpen(true);
            } : undefined}
            onAddPlatform={() => setAddPlatformOpen(true)}
            tierLabel={packTier}
            analyticsFacts={selectedPlatform?.profile_analytics_facts}
            creatorReference={identityCreator.unified_id}
            prChecked={creatorHasPrCategory(identityCreator.categories)}
            prBusy={prCategoryBusy || categoriesBusy}
            canEditPr={Boolean(identityCreator.influencer_id)}
            onTogglePr={handleTogglePrCategory}
          countryCode={identityCreator.country_code ?? ""}
          categories={identityCreator.browse_category_tags ?? identityCreator.categories ?? []}
          categoriesBusy={categoriesBusy || prCategoryBusy}
          onCategoriesChange={identityCreator.influencer_id ? handleCategoriesChange : undefined}
          countryBusy={countryBusy}
          onCountryChange={handleCountryChange}
            kvRows={[
              { label: "Engagement", value: engagementLabel },
              { label: "Avg plays", value: avgPlaysLabel },
              { label: "Quote reference", value: quoteRefLabel },
              {
                label: "Source confidence",
                value: `${Math.round(displayCreator.source_confidence)}%`,
              },
              {
                label: "Verification",
                value: identityCreator.is_platform_verified ? "Verified" : "Unverified",
              },
            ]}
            contextLabel={
              platformName ? `${platformName}${handle ? ` · ${handle}` : ""}` : "Creator"
            }
            workspaceLabel={workspaceLabel ?? (similarTarget?.kind === "quotation" ? "Quotation" : similarTarget?.kind === "shortlist" ? "Shortlist" : contextSlot ? "Campaign" : "Discovery")}
            contextFooter={contextFooter ?? (similarTarget?.kind === "quotation" && identityCreator.influencer_id ? <>
              <span>Quotation context{workspaceReference ? <strong>{workspaceReference}</strong> : null}</span>
              <button type="button" className="tw-b sm" onClick={() => setEditAveragePriceOpen(true)}>Set average price</button>
            </> : null)}
            secondaryActions={packSecondaryActions}
            headerActions={creatorCardV2 ? packHeaderActions : <>{packAssignmentButton}{packSecondaryActions}{packHeaderActions}</>}
            tabs={
              <>
                {(
                  [
                    ["overview", "Overview"],
                    ["contact", "Contact"],
                    ["publications", "Publications"],
                    ["confidence", "Confidence"],
                    ...(contextSlot ? ([["campaign", contextTabLabel]] as const) : []),
                    ...(identityCreator.influencer_id ? ([["bank", "Bank details"]] as const) : []),
                  ] as ReadonlyArray<readonly [DetailTab, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={activeTab === id}
                    onClick={() => setActiveTab(id)}
                  >
                    {label}
                  </button>
                ))}
              </>
            }
            body={
              bankPanel ?? (activeTab === "campaign" && contextSlot ? (
                <div className="creator-detail-sheet-context-slot">{contextSlot}</div>
              ) : (
                <DiscoverySuiteCreatorProfileTabs includeSavedAnalytics={includeSavedAnalytics}
                displayCreator={displayCreator}
                identityCreator={identityCreator}
                platformName={platformName}
                platformKey={selectedPlatform?.platform ?? null}
                metricSources={selectedPlatform?.preferred_metrics}
                followers={
                  selectedPlatform?.follower_count ?? displayCreator.metrics.followers.value
                }
                engagement={displayCreator.metrics.engagement_rate.value}
                avgEngagements={avgEngagementsMetric.value}
                avgLikes={avgLikesMetric.value}
                avgPlays={avgReelsPlaysMetric.value}
                postsPerWeek={displayCreator.metrics.posting_frequency_per_week.value}
                publications={displayCreator.recent_publications ?? []}
                quotationPriceReference={quotationPriceReference}
                history={history}
                historyLoading={loading}
                latestFollowers={latestFollowers}
                enrichmentStatus={enrichmentStatus}
                onShowPublications={() => setActiveTab("publications")}
                onEditContact={() => setEditContactOpen(true)}
                onEditAveragePrice={() => setEditAveragePriceOpen(true)}
                averagePriceInFooter={creatorCardV2 && similarTarget?.kind === "quotation" && Boolean(identityCreator.influencer_id)}
                onEnrichmentStatusChange={(status) => { if (sameCreatorIdentity(activeIdentityRef.current, identityCreator)) setEnrichmentStatus(status); }}
                  onCreatorUpdated={handleCreatorUpdated}
                />
              ))
            }
            similar={similar.map((item) => {
              const itemHandle = item.platforms[0]?.handle?.replace(/^@/, "") ?? null;
              const vm = buildDiscoveryCreatorViewModel(item);
              return {
                unifiedId: item.unified_id,
                displayName: item.display_name,
                handle: itemHandle,
                score: item.similarity_score,
                updatedLabel: formatDiscoveryPackRelativeAge(
                  item.last_enriched_at,
                  item.updated_at
                ),
                avatarUrl: vm.avatarUrl,
                profileUrl: vm.profileUrl,
              };
            })}
            stackDepth={stackDepth}
            renderSimilarAction={(id, content) => { const item = similar.find((candidate) => candidate.unified_id === id); return item ? renderSimilarAction(item, content) : content; }}
            similarLoading={similarLoading}
            onClose={() => {
              if (!nestedDialogOpen) onOpenChange(false);
            }}
            blockDismiss={nestedDialogOpen}
          />
        </Tabs>
        {detailNestedDialogs}
      </>
    );
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && nestedDialogOpen) return;
        onOpenChange(nextOpen);
      }}
      modal={false}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        showOverlay={false}
        style={CREATOR_DETAIL_SHEET_STYLE}
        className={CREATOR_DETAIL_SHEET_CLASS}
        onInteractOutside={preventOutsideDismiss}
        onPointerDownOutside={preventOutsideDismiss}
        onFocusOutside={preventOutsideDismiss}
      >
        <SheetTitle className="sr-only">{identityCreator.display_name} creator profile</SheetTitle>
        <SheetDescription className="sr-only">
          Creator profile, metrics confidence, and similar creators.
        </SheetDescription>

        <Tabs
          value={activeTab}
          onValueChange={(value) => setActiveTab(value as DetailTab)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="creator-detail-sheet-command-bar-wrap shrink-0">
            <div className="creator-detail-sheet-command-bar">
            <div className="creator-detail-sheet-command-bar__actions">
              <div className="creator-detail-sheet-command-bar__context">
                <PanelLeftIcon className="creator-detail-sheet-command-bar__context-icon" aria-hidden />
                <span className="truncate">
                  {platformName ?? "Creator"}
                  {handle ? (
                    <>
                      <span> · </span>
                      <span className="creator-detail-sheet-command-bar__context-handle">{handle}</span>
                    </>
                  ) : null}
                </span>
              </div>
              <div className="creator-detail-sheet-command-bar__action-group">
                {identityCreator.influencer_id ? (
                  <RefreshCreatorMenu includeSavedAnalytics={includeSavedAnalytics}
                    influencerId={identityCreator.influencer_id}
                    unifiedId={identityCreator.unified_id}
                    enrichmentStatus={enrichmentStatus}
                    size="sm"
                    variant="outline"
                    className="creator-detail-sheet-action-btn"
                    platforms={platforms}
                    selectedPlatformAccountId={selectedPlatform?.id}
                    onStatusChange={(status) => { if (sameCreatorIdentity(activeIdentityRef.current, identityCreator)) setEnrichmentStatus(status); }}
                    onCreatorUpdated={handleCreatorUpdated}
                  />
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="creator-detail-sheet-action-btn"
                    disabled
                  >
                    <RefreshCwIcon aria-hidden />
                    Refresh Metrics
                  </Button>
                )}
                {profileUrl ? (
                  <Button asChild variant="outline" size="sm" className="creator-detail-sheet-action-btn">
                    <a href={profileUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLinkIcon aria-hidden />
                      {platformName ? `View on ${platformName}` : "View profile"}
                    </a>
                  </Button>
                ) : null}
                {canEditProfileUrl ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="creator-detail-sheet-action-btn"
                    onClick={() => setEditProfileUrlOpen(true)}
                  >
                    <PencilIcon aria-hidden />
                    Edit URL
                  </Button>
                ) : null}
                {canCombineCreators ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="creator-detail-sheet-action-btn"
                    onClick={() => setCombineCreatorsOpen(true)}
                  >
                    <GitMergeIcon aria-hidden />
                    Combine
                  </Button>
                ) : null}
                <SheetClose asChild>
                  <button
                    type="button"
                    className="creator-detail-sheet-action-btn creator-detail-sheet-action-btn--icon"
                    aria-label="Close"
                  >
                    <XIcon aria-hidden />
                  </button>
                </SheetClose>
              </div>
            </div>

            <div className="creator-detail-sheet-command-bar__body">
              <CreatorDetailSheetIdentityCard
                creator={identityCreator}
                profileUrl={profileUrl}
              />

              <CreatorCategoryEditor plain categories={identityCreator.browse_category_tags ?? identityCreator.categories ?? []} categoriesBusy={categoriesBusy} onCategoriesChange={identityCreator.influencer_id ? handleCategoriesChange : undefined} />

              {platforms.length > 0 ? (
                <div className="creator-detail-sheet-platform-scope">
                  <div className="creator-detail-sheet-platform-row">
                    {platforms.map((platform) => {
                      const active = platform.id === selectedPlatformAccountId;
                      const canRemovePlatform =
                        Boolean(identityCreator.influencer_id) && platforms.length >= 2;
                      return (
                        <div
                          key={platform.id}
                          className={cn(
                            "creator-detail-sheet-platform-pill",
                            active && "creator-detail-sheet-platform-pill--active"
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedPlatformAccountId(platform.id)}
                            className="creator-detail-sheet-platform-pill__select"
                          >
                            <PlatformIcon platform={platform.platform} size="xs" className="size-3 rounded-full border-0" />
                            {platformLabel(platform.platform)}
                          </button>
                          {canRemovePlatform ? (
                            <button
                              type="button"
                              className="creator-detail-sheet-platform-pill__remove"
                              aria-label={`Remove ${platformLabel(platform.platform)} profile`}
                              onClick={(event) => {
                                event.stopPropagation();
                                setPlatformToDelete(platform);
                                setDeletePlatformOpen(true);
                              }}
                            >
                              <XIcon className="size-3" aria-hidden />
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setAddPlatformOpen(true)}
                      className="creator-detail-sheet-platform-pill creator-detail-sheet-platform-pill--add"
                      aria-label="Add platform profile"
                    >
                      <PlusIcon className="size-3" aria-hidden />
                      Add
                    </button>
                  </div>
                  <p className="creator-detail-sheet-platform-scope__note">
                    Switching platform rewrites platform-scoped figures below.
                  </p>
                </div>
              ) : (
                <div className="creator-detail-sheet-platform-row">
                  <button
                    type="button"
                    onClick={() => setAddPlatformOpen(true)}
                    className="creator-detail-sheet-platform-pill creator-detail-sheet-platform-pill--add"
                  >
                    <PlusIcon className="size-3" aria-hidden />
                    Add platform
                  </button>
                </div>
              )}

              <TabsList
                variant="line"
                className="creator-detail-sheet-tabs h-auto w-full justify-start gap-0 overflow-x-auto rounded-none bg-transparent p-0"
              >
                <TabsTrigger value="overview" className={DETAIL_TAB_TRIGGER_CLASS}>
                  Overview
                </TabsTrigger>
                <TabsTrigger value="contact" className={DETAIL_TAB_TRIGGER_CLASS}>
                  Contact
                </TabsTrigger>
                <TabsTrigger value="publications" className={DETAIL_TAB_TRIGGER_CLASS}>
                  Publications
                </TabsTrigger>
                <TabsTrigger value="confidence" className={DETAIL_TAB_TRIGGER_CLASS}>
                  Confidence
                </TabsTrigger>
                {identityCreator.influencer_id && (
                  <TabsTrigger value="bank" className={DETAIL_TAB_TRIGGER_CLASS}>Bank details</TabsTrigger>
                )}
                <TabsTrigger value="similar" className={cn(DETAIL_TAB_TRIGGER_CLASS, "lg:hidden")}>
                  Similar creators
                </TabsTrigger>
              </TabsList>
            </div>
            </div>
          </div>

          <div className="creator-detail-sheet-main min-h-0 flex-1">
            <div className="creator-detail-sheet-scroll min-h-0 min-w-0 flex-1 overflow-y-auto">
            {detailTabPanels}
            {bankPanel && <TabsContent value="bank" className="mt-0 outline-none">{bankPanel}</TabsContent>}
          </div>

            <aside className="creator-detail-sheet-similar-rail hidden lg:flex">
              <div className="creator-detail-sheet-similar-rail__inner">
                <SectionTitle
                  icon={<UsersIcon className="size-3 text-[#0057FF]" />}
                  action={
                    <button
                      type="button"
                      className="creator-detail-sheet-similar-rail__maximize"
                      aria-label="Maximize similar creators"
                      title="Maximize similar creators"
                      onClick={openSimilarCreatorsMaximize}
                    >
                      <Maximize2Icon className="size-3.5" aria-hidden />
                    </button>
                  }
                >
                  Similar creators
                </SectionTitle>
                <div className="creator-detail-sheet-similar-rail__scroll">
                  <SimilarCreatorsList renderAction={renderSimilarAction} similar={similar} loading={similarLoading} compact />
                </div>
              </div>
            </aside>
          </div>
        </Tabs>

        {canAssign || campaignHeaderId ? (
          <div className="creator-detail-sheet-footer">
            <div className="creator-detail-sheet-footer__actions">
              {campaignHeaderId ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="creator-detail-sheet-action-btn"
                  onClick={() =>
                    void addCreatorToCampaignShortlistAction(campaignHeaderId, identityCreator)
                  }
                >
                  Save to shortlist
                </Button>
              ) : null}
              {canAssign ? (
                <Button
                  size="sm"
                  className="creator-detail-sheet-action-btn creator-detail-sheet-action-btn--primary"
                  onClick={() => onAssign?.(identityCreator)}
                >
                  {assignLabel}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </SheetContent>

      {detailNestedDialogs}

    </Sheet>
  );
}
