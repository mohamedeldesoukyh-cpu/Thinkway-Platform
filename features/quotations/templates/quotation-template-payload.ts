import { QUOTATION_CLIENT_LABELS } from "@/features/quotations/constants";
import type { QuotationDocument } from "@/features/quotations/export/quotation-document";
import {
  isCreatorDeckTemplate,
  isLumpSumPricingTemplate,
  isPitchTemplate,
  isShowcaseTemplate,
  type QuotationTemplateVariant,
} from "@/features/quotations/export/quotation-template";
import { getReportPlatformIconTitle } from "@/lib/performance/report/report-platform-icons";
import { pickCreatorDisplayName } from "@/lib/text/decode-html-entities";
import {
  creatorCountLabel,
  formatQuotationMoneyDisplay,
  showcaseInitialsFromHandle,
  tierProfileCountLabel,
  tierSlugFromLabel,
  tierSummaryLabel,
} from "./quotation-template-format";
import type {
  QuotationTemplateFlags,
  QuotationTemplatePayload,
} from "./quotation-template-types";

const LUMP_SUM_NOTE =
  "Deliverables below are covered by a single lump-sum fee; individual creator pricing is not itemized.";

const COMPANY = {
  legalLine: "Thinkway · CR 57920 · VAT 780-879-732",
  address: "44B Saraya Mall, Sheikh Zayed, Giza, Egypt · hello@thinkwaymedia.com",
} as const;

function resolveTemplateFlags(
  template: QuotationTemplateVariant,
  documentKind: QuotationTemplateFlags["documentKind"] = "quotation",
  hideCostAndFees = false
): QuotationTemplateFlags {
  const base: Omit<QuotationTemplateFlags, "documentKind" | "showCostAndFees"> = (() => {
    switch (template) {
      case "lump-sum":
        return {
          showcaseCreators: false,
          pitchCreators: false,
          showCommercialSummary: true,
          pricing: "lump_sum",
          itemizedPricing: false,
          showFees: false,
          includeTerms: true,
          includeAcceptance: true,
        };
      case "showcase":
        return {
          showcaseCreators: true,
          pitchCreators: false,
          showCommercialSummary: false,
          pricing: "none",
          itemizedPricing: false,
          showFees: true,
          includeTerms: false,
          includeAcceptance: false,
        };
      case "pitch":
        return {
          showcaseCreators: true,
          pitchCreators: true,
          showCommercialSummary: false,
          pricing: "none",
          itemizedPricing: false,
          showFees: true,
          includeTerms: false,
          includeAcceptance: false,
        };
      case "pitch-lump-sum":
        return {
          showcaseCreators: true,
          pitchCreators: true,
          showCommercialSummary: true,
          pricing: "lump_sum",
          itemizedPricing: false,
          showFees: false,
          includeTerms: false,
          includeAcceptance: false,
        };
      case "showcase-lump-sum":
        return {
          showcaseCreators: true,
          pitchCreators: false,
          showCommercialSummary: true,
          pricing: "lump_sum",
          itemizedPricing: false,
          showFees: false,
          includeTerms: false,
          includeAcceptance: false,
        };
      default:
        return {
          showcaseCreators: false,
          pitchCreators: false,
          showCommercialSummary: true,
          pricing: "itemized",
          itemizedPricing: true,
          showFees: true,
          includeTerms: true,
          includeAcceptance: true,
        };
    }
  })();

  if (documentKind === "shortlist") {
    return {
      ...base,
      documentKind: "shortlist",
      showCommercialSummary: false,
      pricing: "none",
      itemizedPricing: false,
      showFees: false,
      showCostAndFees: false,
      includeTerms: false,
      includeAcceptance: false,
    };
  }

  const showCostAndFees = hideCostAndFees !== true;
  return {
    ...base,
    documentKind: "quotation",
    showFees: showCostAndFees ? base.showFees : false,
    showCostAndFees,
  };
}

function formatShowcaseQuotationTitle(
  name: string,
  documentKind: QuotationTemplateFlags["documentKind"] = "quotation"
): string {
  const prefix =
    documentKind === "shortlist" ? "Showcase Shortlist — " : "Showcase Quotation — ";
  const rewritten = name.replace(/^(Quotation|Shortlist)\s+[—–-]\s*/i, prefix);
  if (rewritten !== name) return rewritten;
  return `${prefix}${name}`;
}

/** Pitch cover title = campaign / quotation name only (no "Pitch Presentation" prefix). */
function formatPitchQuotationTitle(name: string): string {
  return name
    .replace(/^Pitch Presentation\s*[—–-]\s*/i, "")
    .replace(/^Quotation\s*[—–-]\s*/i, "")
    .trim() || name;
}

function coverKicker(
  template: QuotationTemplateVariant,
  documentKind: QuotationTemplateFlags["documentKind"] = "quotation"
): string {
  if (documentKind === "shortlist") {
    if (template === "pitch-lump-sum") return "Discovery Shortlist · Pitch Lump-Sum";
    if (template === "lump-sum") return "Discovery Shortlist · Lump Sum";
    if (isPitchTemplate(template)) return "Discovery Shortlist · Pitch Presentation";
    if (isShowcaseTemplate(template)) return "Discovery Shortlist · Showcase";
    return "Discovery Shortlist";
  }
  if (template === "pitch-lump-sum") return "Client RFQ Response · Lump-Sum";
  if (template === "lump-sum") return "Client Quotation · Lump Sum";
  if (isPitchTemplate(template)) return "Client RFQ Response";
  if (isShowcaseTemplate(template)) return "Client Quotation · Showcase";
  return "Client Quotation";
}

function coverStat3(doc: QuotationDocument): QuotationTemplatePayload["cover"]["stat3"] {
  if (doc.source === "shortlist") {
    return {
      label: "Avg Engagement",
      value: doc.summary.estimatedEngagement,
      valueShort: doc.summary.estimatedEngagement,
    };
  }
  if (doc.hideCostAndFees) {
    const formatted = formatQuotationMoneyDisplay(doc.summary.grandTotal);
    return {
      label: "Total Investment",
      value: formatted.full,
      valueShort: formatted.short,
    };
  }
  // Showcase covers pair Client Investment with Fees + Total after Fees.
  if (isShowcaseTemplate(doc.template)) {
    const formatted = formatQuotationMoneyDisplay(doc.summary.totalClientCost);
    return {
      label: "Client Investment",
      value: formatted.full,
      valueShort: formatted.short,
    };
  }
  // Pitch covers lead with Total Investment (matches Thinkway deck).
  if (isPitchTemplate(doc.template)) {
    const raw = isLumpSumPricingTemplate(doc.template)
      ? doc.summary.grandTotal
      : doc.summary.totalClientCost;
    const formatted = formatQuotationMoneyDisplay(raw);
    return {
      label: "Total Investment",
      value: formatted.full,
      valueShort: formatted.short,
    };
  }
  const label = isLumpSumPricingTemplate(doc.template)
    ? QUOTATION_CLIENT_LABELS.totalCost
    : QUOTATION_CLIENT_LABELS.clientInvestment;
  const raw = isLumpSumPricingTemplate(doc.template)
    ? doc.summary.grandTotal
    : doc.summary.totalClientCost;
  const formatted = formatQuotationMoneyDisplay(raw);
  return {
    label,
    value: formatted.full,
    valueShort: formatted.short,
  };
}

function coverFeeAndTotalStats(
  doc: QuotationDocument
): Pick<QuotationTemplatePayload["cover"], "feeStat" | "totalAfterFeesStat"> {
  if (doc.source === "shortlist") {
    if (isPitchTemplate(doc.template)) {
      return { feeStat: null, totalAfterFeesStat: null };
    }
    return {
      feeStat: {
        label: "Audience",
        value: doc.summary.audienceSize,
        valueShort: doc.summary.audienceSize,
      },
      totalAfterFeesStat: {
        label: "Est. Reach",
        value: doc.summary.estimatedReach,
        valueShort: doc.summary.estimatedReach,
      },
    };
  }
  const total = formatQuotationMoneyDisplay(doc.summary.grandTotal);
  if (doc.hideCostAndFees) {
    return { feeStat: null, totalAfterFeesStat: null };
  }
  // Pitch decks keep a compact cover. Detailed + Showcase (+ Showcase Lump Sum)
  // show Fees and Total Client Investment after Fees.
  if (isPitchTemplate(doc.template)) {
    return { feeStat: null, totalAfterFeesStat: null };
  }
  if (isLumpSumPricingTemplate(doc.template) && !isShowcaseTemplate(doc.template)) {
    return { feeStat: null, totalAfterFeesStat: null };
  }
  const fee = formatQuotationMoneyDisplay(doc.summary.totalAf);
  return {
    feeStat: {
      label: "Fees",
      value: fee.full,
      valueShort: fee.short,
    },
    totalAfterFeesStat: {
      label: "Total Client Investment after Fees",
      value: total.full,
      valueShort: total.short,
    },
  };
}

/** Average engagement rate per platform across creator groups (for commercial KPI). */
function campaignEngagementByPlatform(
  doc: QuotationDocument
): QuotationTemplatePayload["campaign"]["estEngagementPlatforms"] {
  const buckets = new Map<
    string,
    { sum: number; count: number; avatarUrl: string | null }
  >();

  for (const group of doc.creatorGroups) {
    for (const metric of group.platformMetrics ?? []) {
      const platform = metric.platform?.trim();
      if (!platform) continue;
      const raw = metric.engagement?.replace(/%/g, "").trim();
      const rate = raw && raw !== "—" ? Number(raw) : NaN;
      if (!Number.isFinite(rate)) continue;
      const key = platform.toLowerCase();
      const existing = buckets.get(key);
      if (existing) {
        existing.sum += rate;
        existing.count += 1;
        if (!existing.avatarUrl && metric.avatarUrl) {
          existing.avatarUrl = metric.avatarUrl;
        }
      } else {
        buckets.set(key, {
          sum: rate,
          count: 1,
          avatarUrl: metric.avatarUrl?.trim() || null,
        });
      }
    }
  }

  return [...buckets.entries()].map(([platform, bucket]) => ({
    platform,
    engagement: `${(bucket.sum / bucket.count).toFixed(2)}%`,
    avatarUrl: bucket.avatarUrl,
  }));
}

function insightFromBullets(bullets: string[]): QuotationTemplatePayload["insight"] {
  const normalize = (prefix: string, fallback: string) => {
    const match = bullets.find((bullet) =>
      bullet.toLowerCase().startsWith(prefix.toLowerCase())
    );
    if (!match) return fallback;
    return match
      .replace(/^Category mix:/i, "Category mix —")
      .replace(/^Tier mix:/i, "Tier mix —")
      .replace(/^Campaign scale:/i, "Scale —");
  };
  return {
    categoryMix: normalize("Category mix", ""),
    tierMix: normalize("Tier mix", ""),
    scale: normalize("Campaign scale", ""),
  };
}

function platformLabelFromRow(row: {
  platform: string;
  platformIcons: string[];
  allPlatforms: boolean;
}): string {
  if (row.allPlatforms) return "All platforms";
  if (row.platformIcons.length === 1) {
    return getReportPlatformIconTitle(row.platformIcons[0]!);
  }
  if (row.platform && row.platform !== "—") {
    return row.platform.charAt(0).toUpperCase() + row.platform.slice(1);
  }
  return "—";
}

function deliverableLabel(row: {
  deliverables: string;
  serviceDescription: string;
  type: string;
}): string {
  // Prefer workspace service description (user-facing SSOT) over reconstructed
  // type labels — type aggregation can duplicate posts across deliverable rows.
  if (row.serviceDescription && row.serviceDescription !== "—") {
    return row.serviceDescription;
  }
  if (row.deliverables && row.deliverables !== "—") return row.deliverables;
  return row.type !== "—" ? row.type : "—";
}

function grossFeeAmount(row: { clientCost: string }): string | undefined {
  const egpTail = row.clientCost.match(/([\d,.\s]+)\s*EGP\s*$/i);
  if (egpTail?.[1]) return egpTail[1].trim();
  const parsed = row.clientCost.match(/^([\d,.\s]+)/);
  return parsed?.[1]?.trim();
}

function parseMoneyLeadingAmount(raw: string): number | null {
  const egpTail = raw.match(/([\d,.\s]+)\s*EGP\s*$/i);
  const text = (egpTail?.[1] ?? raw.match(/^([\d,.\s]+)/)?.[1] ?? "").replace(/,/g, "").trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/** Client investment + agency fee (showcase creator pricing after fees). */
function amountAfterFeesDisplay(row: { clientCost: string; af: string }): string | undefined {
  const client = parseMoneyLeadingAmount(row.clientCost);
  if (client == null) return undefined;
  const af = parseMoneyLeadingAmount(row.af) ?? 0;
  return (client + af).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function resolveDisplayedGrossFee(
  row: { clientCost: string; af: string },
  flags: QuotationTemplateFlags
): string | undefined {
  if (!flags.showFees) return undefined;
  // Showcase itemized decks show creator price after AF; Detailed keeps client cost.
  if (flags.showcaseCreators) {
    return amountAfterFeesDisplay(row) ?? grossFeeAmount(row);
  }
  return grossFeeAmount(row);
}

function resolveSectionNumbers(input: {
  template: QuotationTemplateVariant;
  creatorCount: number;
  flags: QuotationTemplateFlags;
}): {
  commercial: string;
  roster: string;
  terms: string;
  acceptance: string;
} {
  const { template, creatorCount, flags } = input;
  if (isCreatorDeckTemplate(template)) {
    const rosterNo = String(creatorCount + 2).padStart(2, "0");
    const commercialNo = flags.showCommercialSummary
      ? String(creatorCount + 3).padStart(2, "0")
      : rosterNo;
    return {
      commercial: commercialNo,
      roster: rosterNo,
      terms: String(creatorCount + (flags.showCommercialSummary ? 4 : 3)).padStart(2, "0"),
      acceptance: String(creatorCount + (flags.showCommercialSummary ? 5 : 4)).padStart(2, "0"),
    };
  }
  return {
    commercial: "02",
    roster: "02",
    terms: "03",
    acceptance: "04",
  };
}

function shortlistCoverSubtitle(doc: QuotationDocument): string {
  const parts: string[] = [];
  if (doc.brandName !== "—") parts.push(doc.brandName);
  if (doc.clientName !== "—") parts.push(doc.clientName);
  const label = parts.length ? parts.join(" · ") : "Discovery roster";
  return `Curated influencer roster prepared exclusively for ${label}.`;
}

export function buildQuotationTemplatePayload(doc: QuotationDocument): QuotationTemplatePayload {
  const documentKind = doc.source === "shortlist" ? "shortlist" : "quotation";
  const flags = resolveTemplateFlags(
    doc.template,
    documentKind,
    Boolean(doc.hideCostAndFees)
  );
  const title = isPitchTemplate(doc.template)
    ? formatPitchQuotationTitle(doc.name)
    : isShowcaseTemplate(doc.template)
      ? formatShowcaseQuotationTitle(doc.name, documentKind)
      : doc.name;
  const sectionNos = resolveSectionNumbers({
    template: doc.template,
    creatorCount: doc.summary.creatorCount,
    flags,
  });

  const commercialHeadline = doc.hideCostAndFees
    ? "Total Investment"
    : flags.itemizedPricing
      ? "Client investment"
      : QUOTATION_CLIENT_LABELS.lumpSumCost.toLowerCase();
  const commercialSubtotal = flags.itemizedPricing
    ? QUOTATION_CLIENT_LABELS.totalClientCost
    : QUOTATION_CLIENT_LABELS.lumpSumCost;

  const totalClient = formatQuotationMoneyDisplay(doc.summary.totalClientCost);
  const totalAf = formatQuotationMoneyDisplay(doc.summary.totalAf);
  const grandTotal = formatQuotationMoneyDisplay(doc.summary.grandTotal);
  const headlineValue = doc.hideCostAndFees ? grandTotal.full : totalClient.full;

  const feeLines = doc.creatorGroups.flatMap((group) =>
    group.rows
      .filter((row) => !row.isCollapsePackageFollower)
      .map((row) => ({
        creator:
          row.isCollapsePackageLeader && row.collapseOptionLabel
            ? `${group.creator} · ${row.collapseOptionLabel}`
            : group.handle !== "—"
              ? group.handle.replace(/^@/, "")
              : group.creator,
        avatarGroupKey:
          group.handle !== "—" ? group.handle.replace(/^@/, "") : group.creator,
        tier: row.tier !== "—" ? row.tier : "—",
        platform: platformLabelFromRow(row),
        deliverable: row.isCollapsePackageLeader
          ? `Collap package · ${deliverableLabel(row)}`
          : deliverableLabel(row),
        formattedDeliverable: row.formattedServiceDescription ? `${row.isCollapsePackageLeader ? 'Collap package · ' : ''}${row.formattedServiceDescription}` : undefined,
        ...(flags.showFees
          ? { grossFee: resolveDisplayedGrossFee(row, flags) }
          : {}),
        avatarInitials: showcaseInitialsFromHandle(group.handle || group.creator),
      }))
  );

  const showcaseCreators = doc.creatorGroups.map((group, index) => {
    const platformIcons =
      group.platformIcons.length > 0
        ? group.platformIcons
        : [
            ...new Set(
              group.rows.flatMap((row) => (row.allPlatforms ? [] : row.platformIcons))
            ),
          ];
    const platforms = platformIcons.map((platform) => getReportPlatformIconTitle(platform));
    if (!platforms.length && group.platform) platforms.push(group.platform);

    return {
      sectionNo: String(index + 2).padStart(2, "0"),
      index: index + 1,
      initials: showcaseInitialsFromHandle(group.handle || group.creator),
      name: pickCreatorDisplayName([group.creator, group.handle], group.handle),
      handle:
        group.handle !== "—"
          ? group.handle.startsWith("@")
            ? group.handle
            : `@${group.handle}`
          : `@${pickCreatorDisplayName([group.creator], group.handle)}`,
      profileUrl: group.profileUrl,
      avatarUrl: group.avatarUrl,
      followers: group.followers,
      engagement: group.engagementRate,
      views: group.views,
      tier: group.rows[0]?.tier ?? "—",
      categories: group.categories.length ? group.categories.join(", ") : "—",
      platforms: platforms.length ? platforms.join(", ") : "—",
      platformIcons,
      platformMetrics: group.platformMetrics,
      publications: (group.publicationShots ?? [])
        .map((shot) => shot.imageUrl)
        .filter(Boolean),
      deliverables: group.rows
        .filter((row) => !row.isCollapsePackageFollower)
        .map((row) => ({
          option:
            row.isCollapsePackageLeader && row.collapseOptionLabel
              ? `Collap · ${row.collapseOptionLabel}`
              : row.option,
          service: row.isCollapsePackageLeader
            ? `Collap package · ${row.serviceDescription}`
            : row.serviceDescription,
          platform: platformLabelFromRow(row),
          platformIcons: row.allPlatforms ? [] : row.platformIcons,
          type: row.type,
          ...(flags.showFees
            ? { grossFee: resolveDisplayedGrossFee(row, flags) }
            : {}),
        })),
    };
  });

  const rosterRows = doc.creatorGroups.map((group) => {
    const platformIcons =
      group.platformIcons.length > 0
        ? group.platformIcons
        : [
            ...new Set(
              group.rows.flatMap((row) => (row.allPlatforms ? [] : row.platformIcons))
            ),
          ];
    const platforms = platformIcons.map((platform) => getReportPlatformIconTitle(platform));
    return {
      handle:
        group.handle !== "—"
          ? group.handle.startsWith("@")
            ? group.handle
            : `@${group.handle}`
          : group.creator,
      avatarUrl: group.avatarUrl,
      profileUrl: group.profileUrl,
      initials: showcaseInitialsFromHandle(group.handle || group.creator),
      followers: group.followers,
      er: group.engagementRate,
      views: group.views,
      tier: group.rows[0]?.tier ?? "—",
      categories: group.categories.length ? group.categories.join(", ") : "—",
      platforms: platforms.length ? platforms.join(", ") : "—",
      platformIcons,
    };
  });

  const tierBreakdown = doc.summary.fullTierBreakdown;

  return {
    flags,
    quotation: {
      number: doc.serial,
      title,
      client: doc.clientName,
      brand: doc.brandName,
      preparedBy: doc.preparedByName,
      issueDate: doc.issueDateLabel,
      validUntil: doc.validityDateLabel,
      version: doc.version,
      status: doc.isExpired ? "EXPIRED" : doc.statusLabel.toUpperCase(),
    },
    cover: {
      kicker: coverKicker(doc.template, documentKind),
      subtitle:
        documentKind === "shortlist"
          ? shortlistCoverSubtitle(doc)
          : isPitchTemplate(doc.template)
            ? doc.clientName && doc.clientName !== "—"
              ? `Influencer marketing proposal prepared in response to ${doc.clientName}'s Request for Quotation.`
              : "Influencer marketing proposal prepared in response to the client's Request for Quotation."
            : doc.preparedForLine.replace(
                /^Prepared exclusively for /i,
                "Influencer marketing proposal prepared exclusively for "
              ) + ".",
      stat3: coverStat3(doc),
      ...coverFeeAndTotalStats(doc),
    },
    campaign: {
      creatorCount: String(doc.summary.creatorCount),
      tierSummary: tierSummaryLabel(doc.summary.tierBreakdown),
      estEngagement: doc.summary.estimatedEngagement,
      estEngagementPlatforms: campaignEngagementByPlatform(doc),
    },
    categories: doc.summary.categoryBreakdown.map((row) => ({
      name: row.label,
      count: String(row.count),
      countLabel: creatorCountLabel(row.count),
      share: row.sharePct,
    })),
    tiers: tierBreakdown.sections.map((section) => ({
      name: section.sectionLabel.charAt(0) + section.sectionLabel.slice(1).toLowerCase(),
      slug: tierSlugFromLabel(section.sectionLabel),
      profileCount: tierProfileCountLabel(section.profileCount),
      followers: section.totalFollowersLabel,
      avgER: section.avgEngagementRate,
      creators: section.creators.map((creator) => ({
        handle: creator.handle,
        platform: creator.platform,
        platformIcons: creator.platformIcons,
        followers: creator.followers,
        views: creator.views,
        category: creator.category,
        er: creator.engagementRate,
        profileUrl: creator.profileUrl,
      })),
    })),
    totals: {
      creatorCount: String(doc.summary.creatorCount),
      followers: tierBreakdown.grandTotalFollowers,
      avgER: tierBreakdown.grandTotalEngagementRate,
    },
    insight: insightFromBullets(doc.summary.insightBullets),
    commercial: {
      sectionNo: sectionNos.commercial,
      headlineLabel: commercialHeadline,
      headlineValue,
      subtotalLabel: commercialSubtotal,
      subtotalValue: totalClient.full,
      agencyFee: totalAf.full,
      totalInclAF: grandTotal.full,
      lumpSumNote: LUMP_SUM_NOTE,
    },
    feeLines,
    showcaseCreators,
    roster: {
      sectionNo: sectionNos.roster,
      rows: rosterRows,
    },
    terms: {
      sectionNo: sectionNos.terms,
      items: doc.termsSections.map((section) => ({
        heading: section.title,
        body: section.body,
      })),
    },
    acceptance: {
      sectionNo: sectionNos.acceptance,
      revision: doc.revisionLine ?? `${doc.version} · Initial issue`,
      preparedByName: doc.preparedByNameSignature ?? doc.preparedByName,
    },
    company: { ...COMPANY },
    footer: {
      left: "Thinkway · hello@thinkwaymedia.com",
    },
  };
}
