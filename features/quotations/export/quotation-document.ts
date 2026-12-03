import { quotationOptionLabel } from "@/lib/quotations/quotation-option-label";
import { isQuotationListTemplate as supportsProposalOptions } from "./quotation-template";
import { applyQuotationTemplatePhotos } from "@/lib/quotations/quotation-template-photos";
import { formatDocumentNumberForDisplay } from "@/lib/documents/format-document-number";
import { creatorFxAmount } from "@/lib/commercial/creator-fx";
/**
 * Pure quotation document model (no DB, no rendering deps).
 */
import { canonicalPlatformKey } from "@/lib/campaigns/deliverable-taxonomy";
import { isOtherService } from "@/lib/commercial/other-service";
import {
  formatDualCurrency,
  fromEgp,
  REPORTING_CURRENCY,
} from "@/lib/commercial/fx-aggregation";
import {
  COLLAPSE_CONTENT_LABEL,
  collapseContentPreviewLabel,
} from "@/lib/discovery/collapse-content";
import {
  QUOTATION_CLIENT_LABELS,
  resolveQuotationStatusLabel,
} from "@/features/quotations/constants";
import { parseQuotationTermsText } from "@/features/quotations/quotation-default-terms";
import { gpHealthExportColor } from "@/features/quotations/quotation-gp-health";
import {
  formatConvertedQuotationValidityLabel,
  formatDateLabel,
  isQuotationOfferExpired,
} from "@/features/quotations/quotation-validity";
import type { QuotationDetail, QuotationItemRow } from "../types";
import { orderCreatorGroups } from "@/lib/quotations/quotation-creator-order";
import type { CreatorTierLabel } from "@/lib/creators/creator-tier";
import { resolveCreatorTierLabel } from "@/lib/creators/creator-tier";
import { formatCreatorCount } from "@/features/discovery/components/creator-search/creator-search-utils";
import {
  formatQuotationCardFollowers,
  formatQuotationEngagementRate,
} from "@/features/quotations/templates/quotation-template-format";
import { deliverableTypeLines } from "@/lib/quotations/quotation-deliverable-types";
import { optimizeQuotationCampaign } from "@/lib/quotations/quotation-optimization";
import { evaluateQuotationDecision } from "@/lib/quotations/quotation-decision";
import {
  computeCampaignForecastFromProfiles,
  forecastCreator,
  quotationItemsToForecastProfiles,
  type CampaignForecastDeliverableInput,
} from "@/lib/campaign-forecast";
import {
  buildQuotationDisplayCategoryBreakdown,
  buildQuotationMainCategoryBreakdown,
  formatQuotationMainCategoryLabels,
  resolveQuotationCreatorMainCategories,
} from "@/lib/quotations/quotation-creator-categories";
import {
  buildExportPlatformMetricRows,
  resolveExportGroupAllPlatforms,
} from "./quotation-export-platform-metrics";
import {
  countUniqueQuotationCreators,
  exportItemPlatformIcons,
  exportQuotedPlatforms,
  exportItemServiceDescription,
  exportItemFormattedServiceDescription,
  exportItemTierLabel,
  exportItemTypeLabel,
  formatCreatorHandle,
  groupQuotationExportItems,
  optionNumberLabel,
  quotationCreatorDuplicateKey,
  resolveExportCreatorProfile,
  resolveExportGroupAvgViews,
  resolveExportGroupEngagementRate,
  resolveExportGroupFollowers,
  resolveExportGroupPlatform,
  resolveExportItemCreatorCategories,
  type QuotationExportItem,
} from "./quotation-export-utils";
import {
  collapsePackageCreatorSignature,
  collapsePackageGroupItems,
  collapsePackageLeaderItem,
  collapsePackageOptionNumber,
} from "@/lib/quotations/quotation-collapse-package";
import { platformLabel } from "@/features/campaigns/line-assignment";
import { buildQuotationCreatorProfileSource } from "@/lib/quotations/quotation-creator-source";
import { pickQuotationExportAvatarUrl, resolveExportAvatarProxyUrl } from "./quotation-export-avatars";
import {
  isLumpSumPricingTemplate,
  isCreatorDeckTemplate,
  isPitchTemplate,
  type QuotationTemplateVariant,
} from "./quotation-template";

export type QuotationDocumentAudience = "client" | "internal";

/** Recent post screenshot for Showcase creator pages (stored thumbnail URLs). */
export type QuotationDocPublicationShot = {
  imageUrl: string;
  postUrl: string | null;
  caption: string | null;
  /** True for reels, TikTok videos, YouTube, etc. */
  isVideo?: boolean;
  /** Same-origin proxy when CDN embed fails (preview/PDF fallback). */
  imageProxyUrl?: string | null;
};

export type QuotationDocPlatformMetric = {
  platform: string;
  followers: string;
  engagement: string;
  views: string;
  profileUrl: string | null;
  avatarUrl: string | null;
};

export type QuotationDocCreatorGroup = {
  itemIds?: string[];
  /** Highest tier across all linked accounts, before report platform filtering. */
  highestPlatformTier?: CreatorTierLabel;
  highestPlatformFollowers?: number;
  creatorKey: string;
  creator: string;
  handle: string;
  profileUrl: string | null;
  avatarUrl: string | null;
  avatarProxyUrl: string | null;
  platform: string | null;
  linkedPlatforms: string[];
  /** All linked platforms for mix/roster icons (not deliverable-only). */
  platformIcons: string[];
  /** Per-platform followers / ER / views for pitch creator slides. */
  platformMetrics: QuotationDocPlatformMetric[];
  followers: string;
  engagementRate: string;
  views: string;
  country: string;
  categories: string[];
  isVerified: boolean;
  optionCount: number;
  /** Showcase only — recent publication screenshots when available. */
  publicationShots: QuotationDocPublicationShot[];
  rows: QuotationDocRow[];
};

export type QuotationDocCollapsePackageCreator = {
  creator: string;
  handle: string;
  platform: string;
  platformIcons: string[];
  avatarUrl: string | null;
  avatarProxyUrl: string | null;
  profileUrl: string | null;
  followers: string;
  engagementRate: string;
  tier: string;
};

export type QuotationDocCollapsePackage = {
  formattedServiceDescription?: string;
  collapseGroupId: string;
  optionLabel: string;
  optionNumber: number;
  serviceDescription: string;
  type: string;
  /** Human-readable platform labels (fallback). */
  platforms: string;
  platformIcons: string[];
  deliverables: string;
  clientCost: string;
  creators: QuotationDocCollapsePackageCreator[];
};

export type QuotationDocCollapseContentGroup = {
  bundleKey: string;
  label: string;
  previewLabel: string;
  optionCount: number;
  packages: QuotationDocCollapsePackage[];
};

export type QuotationDocRow = {
  formattedServiceDescription?: string;
  itemId?: string;
  primaryPlatform?: string;
  quotedPlatforms?: string[];
  creator: string;
  option: string;
  platform: string;
  platformIcons: string[];
  allPlatforms: boolean;
  followers: string;
  engagementRate: string;
  country: string;
  deliverables: string;
  serviceDescription: string;
  tier: string;
  type: string;
  /** Collap package follower rows are identity-only and excluded from commercial tables. */
  isCollapsePackageFollower?: boolean;
  isCollapsePackageLeader?: boolean;
  collapseOptionLabel?: string | null;
  /** Internal only — unit influencer cost. */
  unitCost?: string;
  /** Client cost (revenue). */
  clientCost: string;
  /** Client price including agency fees. */
  totalInvestment?: string;
  /** Internal only. */
  gp?: string;
  gpPct?: string;
  gpColor?: string;
  af: string;
  afPct: string;
  currency: string;
};

export type QuotationDocumentKpi = {
  label: string;
  value: string;
  valueColor?: string;
};

export type QuotationDocumentBreakdown = {
  label: string;
  count: number;
  sharePct: string;
};

export type QuotationDocumentTierRow = {
  handle: string;
  platform: string;
  platformIcons: string[];
  followers: string;
  views: string;
  category: string;
  engagementRate: string;
  estimatedReach: string;
  profileUrl: string | null;
};

export type QuotationDocumentTierSection = {
  tier: CreatorTierLabel;
  sectionLabel: string;
  profileCount: number;
  totalFollowersLabel: string;
  estimatedReachLabel: string;
  reachSharePct: string;
  avgEngagementRate: string;
  creators: QuotationDocumentTierRow[];
  subtotalLabel: string;
  subtotalFollowers: string;
  subtotalEngagementRate: string;
  subtotalEstimatedReach: string;
};

export type QuotationDocumentFullTierBreakdown = {
  title: string;
  sections: QuotationDocumentTierSection[];
  grandTotalLabel: string;
  grandTotalFollowers: string;
  grandTotalEstimatedReach: string;
  grandTotalEngagementRate: string;
};

export type QuotationDocument = {
  isRateCard?: boolean;
  listView?: boolean;
  proposalOptions?: { kind?: "rate_card"; showDeliverables?: boolean; recommended: boolean; document: QuotationDocument }[];
  shortlistCreatorListCost?: import("@/features/discovery/shortlists/creator-list-cost").CreatorListCost;
  creatorListOrder?: string[];
  clientLogo?: string | null;
  /** Group-first display identity; legal clientName remains unchanged. */
  reportPartnerName?: string;
  audience: QuotationDocumentAudience;
  /** Discovery shortlists reuse quotation templates without commercial pricing. */
  source?: "quotation" | "shortlist";
  template: QuotationTemplateVariant;
  /** Client-facing decks hide Cost / Agency Fees and keep Total Investment only. */
  hideCostAndFees?: boolean;
  showPackageVat?: boolean;
  serial: string;
  name: string;
  /** Header display currency (amounts in summary are formatted in this currency). */
  currency: string;
  status: string;
  statusLabel: string;
  isExpired: boolean;
  validityLabel: string;
  clientName: string;
  brandName: string;
  campaignName: string;
  issueDateLabel: string;
  validityDateLabel: string;
  version: string;
  department: string;
  preparedByName: string;
  reviewedByName: string;
  approvedByLabel: string;
  preparedForLine: string;
  dateLabel: string;
  rows: QuotationDocRow[];
  creatorGroups: QuotationDocCreatorGroup[];
  otherServiceRows?: QuotationDocRow[];
  collapseContentGroups: QuotationDocCollapseContentGroup[];
  commercialKpis: QuotationDocumentKpi[];
  summary: {
    totalCost?: string;
    totalClientCost: string;
    totalGpValue?: string;
    totalGpPct?: string;
    gpColor?: string;
    totalAf: string;
    grandTotal: string;
    packageVatAmount?: string;
    packageTotalAfterVat?: string;
    totalAgencyMargin: string;
    creatorCount: number;
    audienceSize: string;
    estimatedReach: string;
    estimatedEngagement: string;
    categoryBreakdown: QuotationDocumentBreakdown[];
    tierBreakdown: QuotationDocumentBreakdown[];
    fullTierBreakdown: QuotationDocumentFullTierBreakdown;
    insightBullets: string[];
    campaignHealthScore?: number;
    campaignDecisionScore?: number;
    launchReadiness?: string | null;
    topDecisionRecommendation?: string | null;
    topOptimizationRecommendation?: string | null;
  };
  notes: string | null;
  termsSections: Array<{ title: string; body: string }>;
  preparedByNameSignature: string | null;
  clientSignatureName: string | null;
  revisionLine: string | null;
};

/** Preview/export display — whole numbers by default; pass decimals for ER. */
const num = (n: number, decimals = 0) =>
  new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number.isFinite(n) ? n : 0);

const TIER_SECTION_ORDER: CreatorTierLabel[] = [
  "Celebrity",
  "Mega",
  "Macro",
  "Mid",
  "Micro",
  "Nano",
  "Unknown",
];

const TIER_SECTION_LABEL: Record<CreatorTierLabel, string> = {
  Celebrity: "CELEBRITY",
  Mega: "MEGA",
  Macro: "MACRO",
  Mid: "MID",
  Micro: "MICRO",
  Nano: "NANO",
  Unknown: "UNKNOWN",
};

function exportHandleLabel(handle: string | null | undefined): string {
  const trimmed = handle?.trim().replace(/^@/, "") ?? "";
  return trimmed || "—";
}

function exportPlatformLabel(platform: string | null | undefined): string {
  const trimmed = platform?.trim();
  if (!trimmed) return "—";
  const key = trimmed.toLowerCase();
  if (key === "instagram") return "Instagram";
  if (key === "tiktok") return "TikTok";
  if (key === "facebook") return "Facebook";
  if (key === "youtube") return "YouTube";
  if (key === "snapchat") return "Snapchat";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function exportEngagementRateLabel(rate: number | null | undefined): string {
  return formatQuotationEngagementRate(rate);
}

function deliverablesFromExportItems(
  items: QuotationExportItem[]
): CampaignForecastDeliverableInput[] {
  const deliverables: CampaignForecastDeliverableInput[] = [];
  for (const item of items) {
    for (const deliverable of item.deliverables ?? []) {
      for (const line of deliverableTypeLines(deliverable)) {
        if (!line.type.trim()) continue;
        deliverables.push({
          contentType: line.type,
          platform: deliverable.platform ?? item.platform,
          quantity: line.quantity,
        });
      }
    }
  }
  return deliverables;
}

function exportGroupEstimatedReach(input: {
  followers: number | null;
  platform: string | null;
  engagementRate?: number | null;
  deliverables?: CampaignForecastDeliverableInput[];
}): number | null {
  const platform =
    input.platform ?? (input.followers != null ? "instagram" : null);
  const forecast = forecastCreator(
    {
      creatorKey: "export",
      followers: input.followers,
      platform,
      engagementRate: input.engagementRate ?? null,
      deliverables: input.deliverables,
    },
    null
  );
  return forecast?.estimatedReach ?? null;
}

function averageFinite(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function buildQuotationFullTierBreakdown(input: {
  groups: ReturnType<typeof groupQuotationExportItems>;
  campaignName: string;
  preferDisplayCategories?: boolean;
}): QuotationDocumentFullTierBreakdown {
  type CreatorEntry = {
    tier: CreatorTierLabel;
    handle: string;
    platform: string;
    platformIcons: string[];
    followers: number | null;
    followersLabel: string;
    viewsLabel: string;
    category: string;
    engagementRate: number | null;
    engagementRateLabel: string;
    estimatedReach: number | null;
    estimatedReachLabel: string;
    profileUrl: string | null;
  };

  const entries: CreatorEntry[] = input.groups.map((group) => {
    const headerItem = group.items[0]!;
    const platform = resolveExportGroupPlatform(group.items);
    const followers = resolveExportGroupFollowers(group.items);
    const engagementRate = resolveExportGroupEngagementRate(group.items, followers);
    const views = resolveExportGroupAvgViews(group.items);
    const deliverables = deliverablesFromExportItems(group.items);
    const tier = resolveCreatorTierLabel({ followers });
    const estimatedReach = exportGroupEstimatedReach({
      followers,
      platform,
      engagementRate,
      deliverables: deliverables.length ? deliverables : undefined,
    });
    const displayCategories = mergeCreatorGroupCategories(group.items);
    const mainCategories = resolveQuotationCreatorMainCategories(displayCategories);
    const category = input.preferDisplayCategories
      ? displayCategories.length > 0
        ? displayCategories.join(", ")
        : formatQuotationMainCategoryLabels(mainCategories)
      : formatQuotationMainCategoryLabels(mainCategories);
    const platformIcons = resolveExportGroupAllPlatforms(group.items);
    const profile = resolveExportCreatorProfile(headerItem);

    return {
      tier,
      handle: exportHandleLabel(headerItem.handle),
      platform:
        platformIcons.length > 1
          ? platformIcons
              .map((value) => exportPlatformLabel(value))
              .filter((value) => value !== "—")
              .join(", ")
          : exportPlatformLabel(platform),
      platformIcons,
      followers,
      followersLabel:
        followers != null ? formatCreatorCount(followers) : "—",
      viewsLabel: views != null ? formatCreatorCount(views) : "—",
      category,
      engagementRate,
      engagementRateLabel: exportEngagementRateLabel(engagementRate),
      estimatedReach,
      estimatedReachLabel:
        estimatedReach != null ? formatCreatorCount(estimatedReach) : "—",
      profileUrl: profile.profileUrl,
    };
  });

  const totalEstimatedReach = entries.reduce(
    (sum, entry) => sum + (entry.estimatedReach ?? 0),
    0
  );

  const sections: QuotationDocumentTierSection[] = TIER_SECTION_ORDER.flatMap(
    (tier) => {
      const creators = entries
        .filter((entry) => entry.tier === tier)
        .sort((a, b) => (b.followers ?? 0) - (a.followers ?? 0));

      if (!creators.length) return [];

      const totalFollowers = creators.reduce(
        (sum, entry) => sum + (entry.followers ?? 0),
        0
      );
      const sectionReach = creators.reduce(
        (sum, entry) => sum + (entry.estimatedReach ?? 0),
        0
      );
      const engagementRates = creators
        .map((entry) => entry.engagementRate)
        .filter((value): value is number => value != null && Number.isFinite(value));
      const avgEr = averageFinite(engagementRates);

      return [
        {
          tier,
          sectionLabel: TIER_SECTION_LABEL[tier],
          profileCount: creators.length,
          totalFollowersLabel: formatCreatorCount(totalFollowers),
          estimatedReachLabel: formatCreatorCount(sectionReach),
          reachSharePct:
            totalEstimatedReach > 0
              ? `${num((sectionReach / totalEstimatedReach) * 100)}%`
              : "0%",
          avgEngagementRate: exportEngagementRateLabel(avgEr),
          creators: creators.map((entry) => ({
            handle: entry.handle,
            platform: entry.platform,
            platformIcons: entry.platformIcons,
            followers: entry.followersLabel,
            views: entry.viewsLabel,
            category: entry.category,
            engagementRate: entry.engagementRateLabel,
            estimatedReach: entry.estimatedReachLabel,
            profileUrl: entry.profileUrl,
          })),
          subtotalLabel: `Subtotal: ${creators.length} influencer${creators.length === 1 ? "" : "s"}`,
          subtotalFollowers: formatCreatorCount(totalFollowers),
          subtotalEngagementRate: exportEngagementRateLabel(avgEr),
          subtotalEstimatedReach: formatCreatorCount(sectionReach),
        },
      ];
    }
  );

  const grandTotalFollowers = entries.reduce(
    (sum, entry) => sum + (entry.followers ?? 0),
    0
  );
  const grandTotalEngagementRates = entries
    .map((entry) => entry.engagementRate)
    .filter((value): value is number => value != null && Number.isFinite(value));
  const grandTotalAvgEr = averageFinite(grandTotalEngagementRates);
  const campaignLabel =
    input.campaignName.trim() && input.campaignName !== "—"
      ? input.campaignName.trim()
      : "Campaign";

  return {
    title: `${campaignLabel.toUpperCase()} | FULL INFLUENCER BREAKDOWN BY TIER`,
    sections,
    grandTotalLabel: `GRAND TOTAL | ${entries.length} Influencer${entries.length === 1 ? "" : "s"}`,
    grandTotalFollowers: formatCreatorCount(grandTotalFollowers),
    grandTotalEstimatedReach: formatCreatorCount(totalEstimatedReach),
    grandTotalEngagementRate: exportEngagementRateLabel(grandTotalAvgEr),
  };
}

function buildBreakdown(
  entries: string[],
  totalCreators: number
): QuotationDocumentBreakdown[] {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const label = entry.trim() || "Uncategorized";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([label, count]) => ({
      label,
      count,
      sharePct: totalCreators > 0 ? `${num((count / totalCreators) * 100)}%` : "0%",
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function buildSummaryInsightBullets(input: {
  creatorCount: number;
  categoryBreakdown: QuotationDocumentBreakdown[];
  tierBreakdown: QuotationDocumentBreakdown[];
  estimatedEngagement: string;
}): string[] {
  const bullets: string[] = [];
  const topCategories = input.categoryBreakdown.slice(0, 3);
  const topTiers = input.tierBreakdown.slice(0, 3);

  if (topCategories.length > 0) {
    bullets.push(
      `Category mix: ${topCategories
        .map((item) => `${item.label} ${item.count}`)
        .join(" · ")}.`
    );
  }

  if (topTiers.length > 0) {
    bullets.push(
      `Tier mix: ${topTiers.map((item) => `${item.label} ${item.count}`).join(" · ")}.`
    );
  }

  if (input.creatorCount > 0) {
    bullets.push(
      `Campaign scale: ${input.creatorCount} creator${input.creatorCount === 1 ? "" : "s"} with average ER ${input.estimatedEngagement}.`
    );
  }

  return bullets;
}

function deliverablesLabel(item: QuotationExportItem): string {
  return exportItemTypeLabel(item);
}

function exportPlatformDisplayLabel(
  item: QuotationExportItem,
  platformFields: ReturnType<typeof exportItemPlatformIcons>
): string {
  if (platformFields.allPlatforms) return "All platforms";
  if (platformFields.platformIcons.length > 1) {
    return platformFields.platformIcons
      .map((platform) => platformLabel(platform))
      .join(" + ");
  }
  if (platformFields.platformIcons.length === 1) {
    return platformLabel(platformFields.platformIcons[0]!);
  }
  const raw = item.platform?.trim();
  return raw ? platformLabel(raw) : "—";
}

type ClientRowMoney = (item: QuotationExportItem, field: "revenue" | "af_value") => string;

function buildDocRow(
  item: QuotationExportItem,
  audience: QuotationDocumentAudience,
  gpTargetPct: number | null | undefined,
  allItems?: readonly QuotationExportItem[],
  clientMoney?: ClientRowMoney
): QuotationDocRow {
  const rowGpColor = gpHealthExportColor({
    gpValueEgp: item.gp_value_egp,
    gpPct: item.gp_pct,
    targetPct: gpTargetPct ?? undefined,
  });
  const platformFields = exportItemPlatformIcons(item);
  const collapseGroupId = item.collapse_group_id ?? null;
  const collapseMembers =
    collapseGroupId && allItems
      ? collapsePackageGroupItems([...allItems], collapseGroupId)
      : [];
  const isCollapsePackageLeader =
    collapseMembers.length > 0 &&
    collapsePackageLeaderItem(collapseMembers).id === item.id;
  const isCollapsePackageFollower =
    collapseMembers.length > 0 && !isCollapsePackageLeader;
  const collapseOptionLabel =
    collapseMembers.length > 0
      ? optionNumberLabel(collapsePackageOptionNumber(allItems ?? [], collapseMembers))
      : null;

  const row: QuotationDocRow = {
    itemId: item.id,
    primaryPlatform: item.platform ? canonicalPlatformKey(item.platform) : undefined,
    quotedPlatforms: exportQuotedPlatforms(item),
    creator: item.creator_name ?? item.handle ?? "Creator",
    option: quotationOptionLabel(item),
    platform: exportPlatformDisplayLabel(item, platformFields),
    platformIcons: platformFields.platformIcons,
    allPlatforms: platformFields.allPlatforms,
    followers: formatQuotationCardFollowers(item.followers),
    engagementRate: exportEngagementRateLabel(item.engagement_rate),
    country: item.country_code ?? "—",
    deliverables: deliverablesLabel(item),
    serviceDescription: item.option_label ? `${quotationOptionLabel(item)} · ${exportItemServiceDescription(item)}` : exportItemServiceDescription(item),
    formattedServiceDescription: item.option_label ? `${quotationOptionLabel(item)} · ${exportItemFormattedServiceDescription(item)}` : exportItemFormattedServiceDescription(item),
    tier: exportItemTierLabel(item),
    type: exportItemTypeLabel(item),
    isCollapsePackageFollower,
    isCollapsePackageLeader,
    collapseOptionLabel,
    clientCost: clientMoney ? clientMoney(item, "revenue") : formatDualCurrency({
      amount: item.revenue,
      currency: item.cost_currency,
      egpAmount: item.revenue_egp,
    }),
    af: clientMoney ? clientMoney(item, "af_value") : formatDualCurrency({
      amount: item.af_value,
      currency: item.cost_currency,
      egpAmount: item.af_value_egp,
    }),
    afPct: `${num(item.af_pct)}%`,
    totalInvestment: clientMoney ? clientMoney({ ...item, revenue: item.revenue + item.af_value, revenue_egp: item.revenue_egp + item.af_value_egp }, "revenue") : formatDualCurrency({
      amount: item.revenue + item.af_value,
      currency: item.cost_currency,
      egpAmount: item.revenue_egp + item.af_value_egp,
    }),
    currency: item.cost_currency,
  };

  if (audience === "internal") {
    row.unitCost = formatDualCurrency({
      amount: item.cost,
      currency: item.cost_currency,
      egpAmount: item.cost_egp,
    });
    row.gp = `${num(item.gp_value_egp)} ${REPORTING_CURRENCY}`;
    row.gpPct = `${num(item.gp_pct)}%`;
    row.gpColor = rowGpColor;
  }

  return row;
}

function mergeCreatorGroupCategories(items: QuotationExportItem[]): string[] {
  const merged = new Set<string>();
  for (const item of items) {
    for (const category of resolveExportItemCreatorCategories(item)) {
      merged.add(category);
    }
  }
  return [...merged].slice(0, 5);
}

function buildCreatorGroup(
  group: ReturnType<typeof groupQuotationExportItems>[number],
  audience: QuotationDocumentAudience,
  gpTargetPct: number | null | undefined,
  allItems: QuotationExportItem[],
  publicationShotsByCreatorKey?: Map<string, QuotationDocPublicationShot[]>,
  clientMoney?: ClientRowMoney
): QuotationDocCreatorGroup {
  const headerItem = group.items[0]!;
  const profile = resolveExportCreatorProfile(headerItem);
  const profileSource = buildQuotationCreatorProfileSource(headerItem);
  const groupFollowers = resolveExportGroupFollowers(group.items);
  const groupEr = resolveExportGroupEngagementRate(group.items, groupFollowers);
  const groupViews = resolveExportGroupAvgViews(group.items);
  const platformIcons = resolveExportGroupAllPlatforms(group.items);
  const platformMetrics = buildExportPlatformMetricRows(group.items);
  // Prefer shortlist/workspace line avatar (same face as Discovery shortlist).
  // Platform CDN is fallback only — first-platform photos often diverge.
  const platformAvatar =
    platformMetrics.find((row) => row.avatarUrl?.trim())?.avatarUrl?.trim() ||
    group.items
      .flatMap((item) => item.export_platforms ?? [])
      .map((account) => account.avatar_url?.trim())
      .find((url) => Boolean(url)) ||
    null;
  // Prefer the enriched shortlist/primary face; platform CDN is ranked fallback only.
  const avatarUrl = pickQuotationExportAvatarUrl(
    profile.avatarUrl,
    headerItem.creator_profile_source?.avatarUrl,
    headerItem.profile_image_url,
    ...platformMetrics.map((row) => row.avatarUrl),
    platformAvatar
  );
  const profileUrl =
    profile.profileUrl ||
    platformMetrics.find((row) => row.profileUrl?.trim())?.profileUrl?.trim() ||
    null;

  const followerCounts = group.items.flatMap(item => [item.followers, ...(item.export_platforms ?? []).map(account => account.followers)])
    .filter((value): value is number => value != null && Number.isFinite(value) && value > 0);
  const highestPlatformFollowers = followerCounts.length ? Math.max(...followerCounts) : 0;

  return {
    highestPlatformFollowers,
    highestPlatformTier: (() => {
      const counts = group.items.flatMap(item => (item.export_platforms ?? []).map(account => account.followers)).filter((value): value is number => value != null && value > 0);
      return counts.length ? resolveCreatorTierLabel({ followers: Math.max(...counts) }) : resolveCreatorTierLabel({ role: exportItemTierLabel(headerItem) });
    })(),
    itemIds: group.items.map(item => item.id),
    creatorKey: group.creatorKey,
    creator: profile.creator,
    handle: profile.handle,
    profileUrl,
    avatarUrl,
    avatarProxyUrl: resolveExportAvatarProxyUrl(
      headerItem,
      profileUrl,
      avatarUrl
    ),
    platform: profile.platform,
    linkedPlatforms:
      platformIcons.length > 0 ? platformIcons : profile.linkedPlatforms,
    platformIcons,
    platformMetrics,
    followers: formatQuotationCardFollowers(groupFollowers),
    engagementRate: exportEngagementRateLabel(groupEr),
    views: groupViews != null ? num(groupViews) : "—",
    country: headerItem.country_code ?? "—",
    categories: mergeCreatorGroupCategories(group.items),
    isVerified: Boolean(profileSource.isVerified),
    optionCount: group.items.length,
    publicationShots: publicationShotsByCreatorKey?.get(group.creatorKey) ?? [],
    rows: group.items.map((item) => buildDocRow(item, audience, gpTargetPct, allItems, clientMoney)),
  };
}

function buildCollapsePackageCreator(item: QuotationExportItem): QuotationDocCollapsePackageCreator {
  const profile = resolveExportCreatorProfile(item);
  const platformFields = exportItemPlatformIcons(item);
  const avatarUrl = pickQuotationExportAvatarUrl(
    profile.avatarUrl,
    item.creator_profile_source?.avatarUrl,
    item.profile_image_url
  );
  return {
    creator: profile.creator,
    handle: formatCreatorHandle(item.handle),
    platform: profile.platform ?? item.platform ?? "—",
    platformIcons: platformFields.platformIcons,
    avatarUrl,
    avatarProxyUrl: resolveExportAvatarProxyUrl(item, profile.profileUrl, avatarUrl),
    profileUrl: profile.profileUrl,
    followers: formatQuotationCardFollowers(item.followers),
    engagementRate: exportEngagementRateLabel(item.engagement_rate),
    tier: exportItemTierLabel(item),
  };
}

function buildCollapsePackage(
  groupItems: QuotationExportItem[],
  allItems: QuotationExportItem[],
  audience: QuotationDocumentAudience,
  gpTargetPct: number | null | undefined,
  clientMoney?: ClientRowMoney
): QuotationDocCollapsePackage {
  const leader = collapsePackageLeaderItem(groupItems);
  const leaderRow = buildDocRow(leader as QuotationExportItem, audience, gpTargetPct, allItems, clientMoney);
  const leaderPlatformFields = exportItemPlatformIcons(leader as QuotationExportItem);

  return {
    collapseGroupId: groupItems[0]!.collapse_group_id!,
    optionLabel: optionNumberLabel(collapsePackageOptionNumber(allItems, groupItems)),
    optionNumber: collapsePackageOptionNumber(allItems, groupItems),
    serviceDescription: leaderRow.serviceDescription,
    formattedServiceDescription: leaderRow.formattedServiceDescription,
    type: leaderRow.type,
    /** Package deliverable platform (leader line) — not a union of every creator profile. */
    platforms: leaderRow.platform,
    platformIcons: leaderPlatformFields.platformIcons,
    deliverables: leaderRow.deliverables,
    clientCost: leaderRow.clientCost,
    creators: groupItems.map((item) => buildCollapsePackageCreator(item)),
  };
}

function buildQuotationCollapseContentGroups(
  items: QuotationExportItem[],
  audience: QuotationDocumentAudience,
  gpTargetPct: number | null | undefined,
  clientMoney?: ClientRowMoney
): QuotationDocCollapseContentGroup[] {
  const byCollapseId = new Map<string, QuotationExportItem[]>();
  for (const item of items) {
    if (!item.collapse_group_id) continue;
    const bucket = byCollapseId.get(item.collapse_group_id) ?? [];
    bucket.push(item);
    byCollapseId.set(item.collapse_group_id, bucket);
  }

  const bySignature = new Map<string, QuotationExportItem[][]>();
  for (const members of byCollapseId.values()) {
    const sortedMembers = [...members].sort(
      (a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id)
    );
    const signature = collapsePackageCreatorSignature(sortedMembers);
    const bucket = bySignature.get(signature) ?? [];
    bucket.push(sortedMembers);
    bySignature.set(signature, bucket);
  }

  const bundles: QuotationDocCollapseContentGroup[] = [];

  for (const [bundleKey, groups] of bySignature.entries()) {
    const sortedGroups = [...groups].sort((left, right) => {
      const leaderLeft = collapsePackageLeaderItem(left);
      const leaderRight = collapsePackageLeaderItem(right);
      return (
        leaderLeft.sort_order - leaderRight.sort_order ||
        leaderLeft.id.localeCompare(leaderRight.id)
      );
    });

    const firstMembers = sortedGroups[0] ?? [];
    const label =
      firstMembers.find((row) => row.collapse_label)?.collapse_label?.trim() ||
      COLLAPSE_CONTENT_LABEL;

    bundles.push({
      bundleKey,
      label,
      previewLabel: collapseContentPreviewLabel(label),
      optionCount: sortedGroups.length,
      packages: sortedGroups.map((members) =>
        buildCollapsePackage(members, items, audience, gpTargetPct, clientMoney)
      ),
    });
  }

  bundles.sort((left, right) => {
    const leaderLeft = collapsePackageLeaderItem(
      byCollapseId.get(left.packages[0]?.collapseGroupId ?? "") ?? []
    );
    const leaderRight = collapsePackageLeaderItem(
      byCollapseId.get(right.packages[0]?.collapseGroupId ?? "") ?? []
    );
    return (
      leaderLeft.sort_order - leaderRight.sort_order ||
      leaderLeft.id.localeCompare(leaderRight.id)
    );
  });

  return bundles;
}

export function buildQuotationDocument(
  detail: QuotationDetail,
  options?: {
    proposalOptions?: import("./proposal-options").ProposalOption[];
    audience?: QuotationDocumentAudience;
    template?: QuotationTemplateVariant;
    /** Filter to specific quotation item IDs (Preview / PDF / PPTX share this selection). */
    itemIds?: string[];
    /** Optional platform subset for icons / metrics (linked platforms). */
    listView?: boolean;
    platforms?: string[] | null;
    /** Showcase: preloaded publication screenshot map keyed by creator duplicate key. */
    publicationShotsByCreatorKey?: Map<string, QuotationDocPublicationShot[]>;
    /** FX rate for `detail.currency` → EGP (used to format client-facing totals). */
    displayFxRateToEgp?: number;
    directRates?: Record<string, number>;
    /** Workspace exports use its saved original-currency preference. */
    showOriginalCurrency?: boolean;
  }
): QuotationDocument {
  const proposals = options?.proposalOptions?.map(option => {
    if (option.kind !== "rate_card") return option;
    const selected = new Set(option.itemIds);
    const keys = new Set(detail.items.filter(item => selected.has(item.id)).map(quotationCreatorDuplicateKey));
    return {...option, itemIds: [...new Set([...option.itemIds, ...detail.items.filter(item => keys.has(quotationCreatorDuplicateKey(item))).map(item => item.id)])]};
  });
  if (proposals?.length) {
    if (!supportsProposalOptions(options?.template ?? "detailed")) throw new Error("Proposal options require a Creator List template.");
    const allowed = new Set(detail.items.map(item => item.id));
    if (proposals.some(option => !option.itemIds.length || option.itemIds.some(id => !allowed.has(id)))) throw new Error("An option contains unavailable quotation lines. Reopen the creator selector to update it.");
    const base = buildQuotationDocument(detail, { ...options, proposalOptions: undefined, itemIds: [...new Set(proposals.flatMap(option => option.itemIds))] });
    base.proposalOptions = proposals.map(option => ({ kind: option.kind, showDeliverables: option.showDeliverables, recommended: option.recommended, document: {...buildQuotationDocument(detail, { ...options, template: option.kind === "rate_card" ? "creator-list" : options?.template, proposalOptions: undefined, itemIds: option.itemIds }), isRateCard: option.kind === "rate_card"} }));
    return base;
  }
  const audience = options?.audience ?? "client";
  const template = options?.template ?? "detailed";
  const hideCostAndFees = Boolean(detail.hideCostAndFees);
  const displayCurrency = (detail.currency || REPORTING_CURRENCY).toUpperCase();
  const displayFxRateToEgp = options?.displayFxRateToEgp ?? 1;
  const formatDisplayMoney = (amountEgp: number, projected?: number) => {
    const amount = projected ?? fromEgp(amountEgp, displayCurrency, displayFxRateToEgp);
    return `${num(amount)} ${displayCurrency}`;
  };
  const publicationShotsByCreatorKey = isCreatorDeckTemplate(template)
    ? options?.publicationShotsByCreatorKey
    : undefined;
  const itemIdSet =
    options?.itemIds && options.itemIds.length > 0 ? new Set(options.itemIds) : null;
  const platformFilterKeys = options?.platforms?.length
    ? new Set(
        options.platforms
          .map((platform) => canonicalPlatformKey(platform))
          .filter(Boolean)
      )
    : null;
  // Platform selection filters icons/metrics only — never drops commercial lines.
  const items = applyQuotationTemplatePhotos((
    itemIdSet
      ? detail.items.filter((item) => itemIdSet.has(item.id))
      : detail.items
  ) as QuotationExportItem[], detail.templateCreatorPhotos);
  const hasCustomFx = items.some(item => item.cost_fx_override || item.revenue_fx_override);
  const projected = hasCustomFx || options?.directRates ? items.reduce((sum, item) => {
    const conversion = { from: item.cost_currency, to: displayCurrency, sourceRateToEgp: item.fx_rate_to_egp, targetRateToEgp: displayFxRateToEgp, directRates: options?.directRates };
    sum.cost += creatorFxAmount(item.cost, { ...conversion, override: item.cost_fx_override });
    sum.revenue += creatorFxAmount(item.revenue, { ...conversion, override: item.revenue_fx_override });
    sum.af += creatorFxAmount(item.af_value, { ...conversion, override: item.revenue_fx_override });
    return sum;
  }, { cost: 0, revenue: 0, af: 0 }) : undefined;
  const selectionActive = Boolean(itemIdSet);
  const selectedCostEgp = selectionActive
    ? items.reduce((sum, item) => sum + (Number(item.cost_egp) || 0), 0)
    : detail.total_cost_egp;
  const selectedRevenueEgp = selectionActive
    ? items.reduce((sum, item) => sum + (Number(item.revenue_egp) || 0), 0)
    : detail.total_revenue_egp;
  const selectedAfEgp = selectionActive
    ? items.reduce((sum, item) => sum + (Number(item.af_value_egp) || 0), 0)
    : detail.total_af_egp;
  const selectedGpValueEgp = selectionActive
    ? items.reduce((sum, item) => sum + (Number(item.gp_value_egp) || 0), 0)
    : detail.total_gp_value_egp;
  const selectedGpPct =
    selectedRevenueEgp > 0 ? (selectedGpValueEgp / selectedRevenueEgp) * 100 : 0;
  const selectedAgencyMarginEgp = selectionActive
    ? selectedAfEgp
    : detail.total_agency_margin_egp;
  const expired = isQuotationOfferExpired({
    validityDate: detail.validity_date,
    campaignHeaderId: detail.campaign_header_id,
    status: detail.status,
  });
  const statusLabel = resolveQuotationStatusLabel({
    status: detail.status,
    validityDate: detail.validity_date,
    isExpired: expired,
    campaignHeaderId: detail.campaign_header_id,
  });

  const originalCurrency = audience === "client" && (options?.showOriginalCurrency ?? detail.showOriginalCurrency) === true;
  const clientMoney: ClientRowMoney | undefined = audience === "client" && (originalCurrency || options?.showOriginalCurrency !== undefined || options?.directRates)
    ? (item, field) => {
        const amount = item[field];
        if (originalCurrency) return `${num(amount)} ${item.cost_currency.toUpperCase()}`;
        const converted = item.revenue_fx_override || options?.directRates
          ? creatorFxAmount(amount, { from: item.cost_currency, to: displayCurrency, sourceRateToEgp: item.fx_rate_to_egp, targetRateToEgp: displayFxRateToEgp, override: item.revenue_fx_override, directRates: options?.directRates })
          : fromEgp(field === "revenue" ? item.revenue_egp : item.af_value_egp, displayCurrency, displayFxRateToEgp);
        const display = `${num(converted)} ${displayCurrency}`;
        return display;
      } : undefined;
  const otherServiceRows = items.filter(isOtherService).map(item => buildDocRow(item, audience, detail.gp_target_pct, items, clientMoney));
  const creatorGroups = groupQuotationExportItems(items.filter(item => !isOtherService(item))).map((group) =>
    buildCreatorGroup(
      group,
      audience,
      detail.gp_target_pct,
      items,
      publicationShotsByCreatorKey,
      clientMoney
    )
  );
  const collapseContentGroups = buildQuotationCollapseContentGroups(
    items,
    audience,
    detail.gp_target_pct,
    clientMoney
  );
  const exportGroups = groupQuotationExportItems(items.filter(item => !isOtherService(item)));
  const uniqueCreatorCount = countUniqueQuotationCreators(items);
  const formatSharePct = (count: number, total: number) =>
    total > 0 ? `${num((count / total) * 100)}%` : "0%";
  const categoryBreakdown = isPitchTemplate(template)
    ? buildQuotationDisplayCategoryBreakdown({
        creatorGroups,
        totalCreators: uniqueCreatorCount,
        formatSharePct,
        maxLabels: 8,
      })
    : buildQuotationMainCategoryBreakdown({
        creatorGroups,
        totalCreators: uniqueCreatorCount,
        formatSharePct,
      });
  const tierBreakdown = buildBreakdown(
    creatorGroups.map((group) => {
      const tier = group.rows[0]?.tier?.trim();
      return tier && tier !== "—" ? tier : "Unknown";
    }),
    uniqueCreatorCount
  );
  const fullTierBreakdown = buildQuotationFullTierBreakdown({
    groups: exportGroups,
    campaignName: detail.campaign_name ?? detail.name,
    preferDisplayCategories: isPitchTemplate(template),
  });
  const rosterForecast = computeCampaignForecastFromProfiles(
    quotationItemsToForecastProfiles(items.filter(item => !isOtherService(item)) as QuotationItemRow[])
  );
  const optimization = optimizeQuotationCampaign(items as QuotationItemRow[], {
    budgetAmount: selectedRevenueEgp + selectedAfEgp,
    currency: REPORTING_CURRENCY,
    campaignPlatform: items[0]?.platform ?? null,
  });
  const decision = evaluateQuotationDecision(items as QuotationItemRow[], {
    commercial: {
      budget: { amount: selectedRevenueEgp + selectedAfEgp, currency: REPORTING_CURRENCY },
    },
    platforms: items[0]?.platform ? [items[0].platform] : [],
  });

  const gpColor = gpHealthExportColor({
    gpValueEgp: selectedGpValueEgp,
    gpPct: selectionActive ? selectedGpPct : detail.total_gp_pct,
    targetPct: detail.gp_target_pct,
  });

  const avgEr =
    !selectionActive && detail.estimated_engagement_rate != null
      ? exportEngagementRateLabel(detail.estimated_engagement_rate)
      : rosterForecast.averageEngagementRate != null
        ? exportEngagementRateLabel(rosterForecast.averageEngagementRate)
        : "—";

  const nativeTotal = (field: "revenue" | "af_value" | "total", multiplier = 1) => {
    const totals = new Map<string, number>();
    for (const item of items) {
      const currency = item.cost_currency.toUpperCase();
      const amount = field === "total" ? item.revenue + item.af_value : item[field];
      totals.set(currency, (totals.get(currency) ?? 0) + amount);
    }
    return [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([currency, amount]) => `${num(Math.round(amount * multiplier * 100) / 100)} ${currency}`).join(" · ");
  };
  const totalClientCost = originalCurrency ? nativeTotal("revenue") : formatDisplayMoney(selectedRevenueEgp, projected?.revenue);
  const totalAf = originalCurrency ? nativeTotal("af_value") : formatDisplayMoney(selectedAfEgp, projected?.af);
  const totalAgencyMargin = formatDisplayMoney(selectedAgencyMarginEgp, projected ? projected.revenue + projected.af - projected.cost : undefined);
  const grandTotal = originalCurrency ? nativeTotal("total") : formatDisplayMoney(selectedRevenueEgp + selectedAfEgp, projected ? projected.revenue + projected.af : undefined);
  const insightBullets = buildSummaryInsightBullets({
    creatorCount: uniqueCreatorCount,
    categoryBreakdown,
    tierBreakdown,
    estimatedEngagement: avgEr,
  });

  const clientKpis: QuotationDocumentKpi[] = [
    { label: "Creators", value: String(uniqueCreatorCount) },
    { label: "Audience Size", value: num(rosterForecast.audienceSize) },
    { label: "Est. Engagement", value: avgEr },
    ...(isCreatorDeckTemplate(template) && !isLumpSumPricingTemplate(template)
      ? []
      : hideCostAndFees
        ? [{ label: "Total Investment", value: grandTotal }]
        : isLumpSumPricingTemplate(template)
        ? [
            { label: QUOTATION_CLIENT_LABELS.lumpSumCost, value: totalClientCost },
            { label: QUOTATION_CLIENT_LABELS.totalAgencyFee, value: totalAf },
            { label: QUOTATION_CLIENT_LABELS.totalCost, value: grandTotal },
          ]
        : [{ label: QUOTATION_CLIENT_LABELS.totalAgencyFee, value: totalAf }]),
  ];

  const gpPctForDisplay = selectionActive ? selectedGpPct : detail.total_gp_pct;
  const internalKpis: QuotationDocumentKpi[] = [
    ...clientKpis.slice(0, 3),
    { label: "Total Cost", value: formatDisplayMoney(selectedCostEgp, projected?.cost) },
    ...clientKpis.slice(3),
    {
      label: "Gross Profit",
      value: formatDisplayMoney(selectedGpValueEgp, projected ? projected.revenue - projected.cost : undefined),
      valueColor: gpColor,
    },
    { label: "GP %", value: `${num(gpPctForDisplay)}%`, valueColor: gpColor },
  ];

  const filteredCreatorGroups = platformFilterKeys
    ? creatorGroups.map((group) => ({
        ...group,
        platformIcons: group.platformIcons.filter((platform) =>
          platformFilterKeys.has(canonicalPlatformKey(platform))
        ),
        platformMetrics: group.platformMetrics.filter((row) =>
          platformFilterKeys.has(canonicalPlatformKey(row.platform))
        ),
      }))
    : creatorGroups;

  return {
    audience,
    source: "quotation",
    listView: Boolean(options?.listView),
    creatorListOrder: detail.creatorListOrder,
    template,
    hideCostAndFees,
    showPackageVat: Boolean(detail.showPackageVat),
    serial: formatDocumentNumberForDisplay(detail.serial_number ?? "QT-PENDING"),
    name: detail.name,
    currency: displayCurrency,
    status: detail.status,
    statusLabel,
    isExpired: expired,
    validityLabel: formatConvertedQuotationValidityLabel({
      validityDate: detail.validity_date,
      campaignHeaderId: detail.campaign_header_id,
      status: detail.status,
    }),
    clientName: detail.client_name ?? "—",
    brandName: detail.brand_name ?? "—",
    campaignName: detail.campaign_name ?? "—",
    issueDateLabel: formatDateLabel(detail.issue_date),
    validityDateLabel: formatDateLabel(detail.validity_date),
    version: detail.version || "v1.0",
    department: detail.department ?? "Influencer Marketing",
    preparedByName: detail.prepared_by_name ?? detail.owner_name ?? "—",
    reviewedByName: detail.reviewed_by_name ?? "—",
    approvedByLabel: detail.approved_at
      ? formatDateLabel(detail.approved_at.slice(0, 10))
      : "Pending",
    preparedForLine: detail.client_name
      ? `Prepared exclusively for ${detail.client_name}`
      : "Prepared exclusively for the named Client",
    dateLabel: formatDateLabel(detail.issue_date),
    rows: [...filteredCreatorGroups.flatMap((group) => group.rows), ...otherServiceRows],
    otherServiceRows,
    creatorGroups: orderCreatorGroups(filteredCreatorGroups, detail.creatorListOrder, group => group.itemIds ?? []),
    collapseContentGroups,
    commercialKpis: audience === "internal" ? internalKpis : clientKpis,
    summary: {
      ...(audience === "internal"
        ? {
            totalCost: formatDisplayMoney(selectedCostEgp, projected?.cost),
            totalGpValue: formatDisplayMoney(selectedGpValueEgp, projected ? projected.revenue - projected.cost : undefined),
            totalGpPct: `${num(gpPctForDisplay)}%`,
            gpColor,
          }
        : {}),
      totalClientCost,
      totalAf,
      grandTotal,
      packageVatAmount: originalCurrency ? nativeTotal("total", 0.14) : formatDisplayMoney(Math.round((selectedRevenueEgp + selectedAfEgp) * 14) / 100, projected ? Math.round((projected.revenue + projected.af) * 14) / 100 : undefined),
      packageTotalAfterVat: originalCurrency ? nativeTotal("total", 1.14) : formatDisplayMoney(selectedRevenueEgp + selectedAfEgp + Math.round((selectedRevenueEgp + selectedAfEgp) * 14) / 100, projected ? projected.revenue + projected.af + Math.round((projected.revenue + projected.af) * 14) / 100 : undefined),
      totalAgencyMargin,
      creatorCount: uniqueCreatorCount,
      audienceSize: num(rosterForecast.audienceSize),
      estimatedReach: num(rosterForecast.estimatedReach),
      estimatedEngagement: avgEr,
      categoryBreakdown,
      tierBreakdown,
      fullTierBreakdown,
      insightBullets,
      campaignHealthScore: optimization.healthScore.overall,
      campaignDecisionScore: decision.decisionScore.overall,
      launchReadiness: decision.readinessLabel,
      topDecisionRecommendation: decision.approvalSummary.recommendation,
      topOptimizationRecommendation: optimization.recommendations[0]?.action ?? null,
    },
    notes: detail.notes,
    termsSections: parseQuotationTermsText(detail.terms),
    preparedByNameSignature: detail.prepared_by_name,
    clientSignatureName: detail.client_signature_name,
    revisionLine: detail.revisions[0]
      ? `${detail.revisions[0].version} · ${detail.revisions[0].updated_by_name ?? "System"} · ${formatDateLabel(detail.revisions[0].created_at.slice(0, 10))}${detail.revisions[0].change_summary ? ` — ${detail.revisions[0].change_summary}` : ""}`
      : `${detail.version} · Initial issue`,
  };
}
