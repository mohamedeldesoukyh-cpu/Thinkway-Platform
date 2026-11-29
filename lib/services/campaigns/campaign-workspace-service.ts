import { readFreeClientPrice } from "@/lib/commercial/free-client-price";
import { readRevenueShare, revenueShareAmount } from "@/lib/campaigns/revenue-share";
import { loadVendorIoReopenEligibility } from "@/lib/io/vendor-io-query-helpers";
import { creatorFxAmount } from "@/lib/commercial/creator-fx";
import { resolveQuotationDisplayRates } from "@/lib/commercial/quotation-fx-server";
import { applyCampaignFxRates, readCampaignFxRates } from "@/lib/campaigns/campaign-fx-rates";
import { getCampaignPoFxTotals, resolveFxPoSummary } from "@/lib/finance/po/fx-totals";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildCampaignApprovalRegister } from "@/lib/campaigns/campaign-approval-register";

import { resolveCountryCode } from "@/lib/creators/country-code";
import { resolveUnifiedCreatorsByRefs } from "@/lib/creators/unified-browse";
import { filterUuids, isUuid } from "@/lib/validation/uuid";
import { traceCampaignRoute, traceCampaignRouteError } from "@/lib/performance/campaign-route-trace";
import {
  resolveWorkspacePoAlert,
} from "@/lib/finance/po/operational-budget";
import type { PoStatus } from "@/lib/finance/po/status";
import { resolveVatRateForCountry } from "@/lib/vat/queries";
import {
  getCampaignClientIo,
  getCampaignVendorIos,
  getClientIoSendHistory,
  getClientIoSendRecipients,
} from "@/lib/io/campaign-io-queries";
import { fetchClientIoVersionHistory } from "@/lib/io/client-io-query";
import { listClientIoMilestones } from "@/lib/io/client-io-milestones-service";
import { buildActiveVendorIoLinkMap } from "@/lib/io/vendor-io-active-link";
import { buildActiveVendorIoDocumentMap } from "@/lib/io/vendor-io-document-map";
import { syncCampaignHeaderStatus } from "@/lib/campaigns/sync-campaign-header-status";
import type { CampaignLineBillingStatus } from "@/lib/domains/billing/types";
import { METADATA_PLATFORM_KEY } from "@/lib/campaigns/constants";
import { readAssignmentUsagePeriod } from "@/lib/campaigns/assignment-usage-period";
import { resolveQuotationServiceDescription } from "@/lib/campaigns/quotation-service-description";
import { readCampaignTargetMarket } from "@/lib/campaigns/target-market";
import type { QuotationDeliverable } from "@/lib/domains/commercial/quotation-types";
import {
  deriveLinePaymentStatus,
  deriveWorkflowStage,
  mapDeliverableDisplayStatus,
  type CampaignLineWorkspace,
  type CampaignWorkspace,
} from "@/lib/domains/campaign/workspace-types";
import {
  countLineDeliverables,
  parseLineAssignment,
  platformLabel,
} from "@/lib/campaigns/line-assignment";
import { rollupLineClientCommercial, assignmentClientBilling } from "@/lib/assignments/client-billing-commercial";
import { aggregateCampaignDisplayFinancials } from "@/lib/campaigns/campaign-display-financials";
import { resolveRateToEgp } from "@/lib/commercial/fx-server";
import {
  fetchCampaignApprovals,
  fetchCampaignAuditLogs,
  fetchCampaignDeliverables,
  fetchCampaignHeaderWithRelations,
  fetchCampaignInfluencers,
  fetchCampaignInvoices,
  fetchCampaignLines,
  fetchInfluencerPlatformAccounts,
  fetchPaymentsForInvoiceIds,
  fetchProfileNamesByIds,
} from "./repositories/workspace-repository";
import {
  fetchInfluencerAvatarMetaMap,
  resolveInfluencerAvatarFieldsFromMeta,
} from "@/lib/creators/influencer-avatar-meta";
import { getCampaignIntelligenceForHeader } from "@/lib/domains/intelligence/campaign-intelligence-object";
import { formatCampaignRequirements } from "@/features/campaign-intelligence-profile/services/format-campaign-requirements";
import { normalizeCampaignIntelligenceProfile } from "@/features/campaign-intelligence-profile/services/normalize-profile";
import { loadOpenChangeImpactSignals } from "@/lib/change-impact/load-open-assessments";

type HeaderWithRelations = {
  id: string;
  document_number: string;
  name: string;
  description: string | null;
  brief: string | null;
  campaign_intelligence_profile_id?: string | null;
  status: CampaignWorkspace["status"];
  currency_code: string;
  start_date: string | null;
  end_date: string | null;
  metadata: Record<string, unknown>;
  brand: {
    id: string;
    name: string;
    document_number: string;
    currency_code?: string | null;
  } | null;
  client: {
    id: string;
    name: string;
    document_number: string;
    legal_name: string | null;
  } | null;
  group: { id: string; name: string; document_number: string } | null;
  team: { id: string; name: string } | null;
  account_manager: CampaignWorkspace["account_manager"];
};

type LineRow = {
  id: string;
  document_number: string;
  name: string;
  description: string | null;
  source_quotation_item_id?: string | null;
  status: CampaignWorkspace["status"];
  platform: string | null;
  metadata: Record<string, unknown>;
  revenue: number;
  cost: number;
  revenue_before_vat?: number;
  usage_rights_amount?: number;
  usage_rights_cost?: number;
  agency_fee_percent?: number;
  agency_fee_amount?: number;
  revenue_vat_percent?: number;
  revenue_vat_amount?: number;
  revenue_after_vat?: number;
  revenue_vat_exempt?: boolean;
  fx_cost_revenue_cross_rate?: number | null;
  cost_fx_override?: string | null;
  revenue_fx_override?: string | null;
  cost_received?: number | null;
  cost_received_currency?: string | null;
  fx_from_currency?: string | null;
  cost_before_vat?: number;
  cost_vat_percent?: number;
  cost_vat_amount?: number;
  cost_after_vat?: number;
  cost_vat_exempt?: boolean;
  vat_locked?: boolean;
  profit: number;
  profit_margin: number;
  po_amount: number;
  po_consumed: number;
  remaining_po: number;
  currency_code: string;
  start_date: string | null;
  end_date: string | null;
  billing_status: CampaignLineBillingStatus;
  assignment_status: import("@/lib/domains/campaign/workspace-types").CampaignLineAssignmentStatus;
  revenue_locked: boolean;
  cost_locked: boolean;
  vendor_assignment_locked: boolean;
  finance_override_until?: string | null;
  invoice_id: string | null;
  operational_status?: string | null;
  vendor_io_id?: string | null;
};

export async function getCampaignWorkspace(
  supabase: SupabaseClient,
  userId: string,
  campaignId: string
): Promise<CampaignWorkspace | null> {
  if (!isUuid(campaignId)) {
    return null;
  }

  traceCampaignRoute("workspace:load:start", { campaignId });

  const user = { id: userId };

  const { data: header, error: headerError } = await fetchCampaignHeaderWithRelations(supabase, campaignId);

  if (headerError) {
    traceCampaignRouteError("workspace:header-query", headerError, { campaignId });
    throw new Error(headerError.message);
  }
  if (!header) {
    traceCampaignRoute("workspace:header-not-found", { campaignId });
    return null;
  }

  try {
    const statusSync = await syncCampaignHeaderStatus(supabase, campaignId);
    if (statusSync.updated) {
      (header as { status: string }).status = statusSync.status;
    }
  } catch (error) {
    console.warn("[campaign-workspace] syncCampaignHeaderStatus failed", error);
  }

  const [
    linesResult,
    vendorsResult,
    deliverablesResult,
    invoicesResult,
    clientIo,
    vendorIos,
    changeImpactSignals,
  ] = await Promise.all([
    fetchCampaignLines(supabase, campaignId),
    fetchCampaignInfluencers(supabase, campaignId),
    fetchCampaignDeliverables(supabase, campaignId),
    fetchCampaignInvoices(supabase, campaignId),
    getCampaignClientIo(campaignId),
    getCampaignVendorIos(campaignId),
    loadOpenChangeImpactSignals(supabase, campaignId).catch(() => []),
  ]);

  const scopedLineIds = (linesResult.data ?? []).map((line) => (line as { id: string }).id);
  const scopedVendorIds = (vendorsResult.data ?? []).map(
    (vendor) => (vendor as { id: string }).id
  );
  const scopedDeliverableIds = (deliverablesResult.data ?? []).map(
    (deliverable) => (deliverable as { id: string }).id
  );

  // STAB-015: operational units live on assignment_deliverables; legacy deliverables may be empty.
  let assignmentDeliverableCount = 0;
  // STAB-027: uploaded evidence from assignment_post_schedule (not legacy deliverables).
  let assignmentUploadedDeliverableCount = 0;
  // STAB-028: Publication Live requires campaign_publications rows, not Posted alone.
  let publicationCount = 0;
  {
    const { count: pubCount, error: publicationCountError } = await supabase
      .from("campaign_publications")
      .select("id", { count: "exact", head: true })
      .eq("campaign_header_id", campaignId);
    if (publicationCountError) {
      console.warn(
        "[campaign-workspace] campaign_publications count failed",
        publicationCountError.message
      );
    } else {
      publicationCount = pubCount ?? 0;
    }
  }
  if (scopedLineIds.length > 0) {
    const { count, error: assignmentDeliverableCountError } = await supabase
      .from("assignment_deliverables")
      .select("id", { count: "exact", head: true })
      .in("campaign_line_id", scopedLineIds);
    if (assignmentDeliverableCountError) {
      console.warn(
        "[campaign-workspace] assignment_deliverables count failed",
        assignmentDeliverableCountError.message
      );
    } else {
      assignmentDeliverableCount = count ?? 0;
    }

    const { count: uploadedCount, error: uploadedCountError } = await supabase
      .from("assignment_post_schedule")
      .select("id", { count: "exact", head: true })
      .in("campaign_line_id", scopedLineIds)
      .in("status", ["posted", "approved"]);
    if (uploadedCountError) {
      console.warn(
        "[campaign-workspace] assignment_post_schedule uploaded count failed",
        uploadedCountError.message
      );
    } else {
      assignmentUploadedDeliverableCount = uploadedCount ?? 0;
    }
  }

  const [approvalsResult, auditResult] = await Promise.all([
    fetchCampaignApprovals(supabase, campaignId, {
      vendorIds: scopedVendorIds,
      deliverableIds: scopedDeliverableIds,
    }),
    fetchCampaignAuditLogs(supabase, campaignId, {
      lineIds: scopedLineIds,
      vendorIds: scopedVendorIds,
      deliverableIds: scopedDeliverableIds,
    }),
  ]);

  if (linesResult.error) {
    throw new Error(linesResult.error.message);
  }
  if (vendorsResult.error) {
    throw new Error(vendorsResult.error.message);
  }

  const lines = (linesResult.data ?? []) as unknown as LineRow[];
  await hydrateMissingLineDescriptionsFromQuotation(supabase, lines);
  const lineIds = new Set(lines.map((l) => l.id));
  const { data: documentLocks, error: documentLockError } = await supabase.rpc("assignment_commercial_locks" as never, { p_lines: [...lineIds] } as never);
  if (documentLockError) console.error("[campaign-workspace] Cannot verify document commercial locks", documentLockError.message);
  const documentLockMap = new Map(((documentLocks ?? []) as { line_id: string; cost_locked: boolean; client_locked: boolean }[]).map(lock => [lock.line_id, lock]));
  const { data: postedLocks, error: postedLockError } = await supabase.rpc("assignment_accounting_locks" as never, { p_lines: [...lineIds] } as never);
  if (postedLockError) throw new Error("Cannot verify posted assignment locks: " + postedLockError.message);
  const postedLineIds = new Set(((postedLocks ?? []) as { line_id: string; posted: boolean }[]).filter(lock => lock.posted).map(lock => lock.line_id));
  const { data: budgetOptions, error: budgetError } = await supabase.rpc("assignment_invoice_budget_options" as never, { p_lines: [...lineIds] } as never);
  if (budgetError) throw new Error("Cannot verify revenue budget eligibility: " + budgetError.message);
  const budgetLineIds = new Set(((budgetOptions ?? []) as { line_id: string; editable: boolean }[]).filter(row => row.editable).map(row => row.line_id));
  const lineDocMap = new Map(lines.map((l) => [l.id, l.document_number]));
  const vendorIoDocById = new Map(
    (vendorIos ?? []).map((vio) => {
      const row = vio as unknown as { id: string; document_number?: string | null };
      return [row.id, row.document_number ?? ""] as const;
    })
  );

  const lineVendorIoIds = lines
    .map((l) => l.vendor_io_id)
    .filter((id): id is string => Boolean(id));
  const [activeVendorIoDocMap, activeVendorIoLinkMap, vendorIoReopenChecks] = await Promise.all([
    buildActiveVendorIoDocumentMap(supabase, lineVendorIoIds),
    buildActiveVendorIoLinkMap(supabase, lineVendorIoIds),
    loadVendorIoReopenEligibility(supabase, lineVendorIoIds),
  ]);

  const vendorInfluencerIds = (vendorsResult.data ?? []).map(
    (v) => (v as { influencer_id: string }).influencer_id
  );
  const assignmentInfluencerIds = lines
    .map((line) => parseLineAssignment(line.metadata as Record<string, unknown>)?.influencer_id)
    .filter((id): id is string => Boolean(id));

  const influencerIds = filterUuids([...vendorInfluencerIds, ...assignmentInfluencerIds]);
  const canonicalCreators = await resolveUnifiedCreatorsByRefs(
    supabase, { influencerIds }, { omitHeavyFields: true, skipDna: false }
  );

  let platformAccounts: {
    influencer_id: string;
    platform: string;
    handle: string;
    profile_url: string | null;
    follower_count: number | null;
    engagement_rate: number | null;
  }[] = [];

  if (influencerIds.length > 0) {
    const missingIds = influencerIds.filter((id) => !canonicalCreators.byInfluencerId.has(id));
    platformAccounts = missingIds.length
      ? await fetchInfluencerPlatformAccounts(supabase, missingIds)
      : [];
    for (const [influencerId, creator] of canonicalCreators.byInfluencerId) {
      platformAccounts.push(...creator.platforms.map((account) => ({
        ...account, influencer_id: influencerId,
      })));
    }
  }

  const missingAvatarIds = influencerIds.filter((id) => !canonicalCreators.byInfluencerId.has(id));
  const influencerAvatarMeta =
    missingAvatarIds.length > 0
      ? await fetchInfluencerAvatarMetaMap(supabase, missingAvatarIds)
      : new Map();

  const accountsByInfluencer = new Map<string, typeof platformAccounts>();
  for (const account of platformAccounts) {
    const list = accountsByInfluencer.get(account.influencer_id) ?? [];
    list.push(account);
    accountsByInfluencer.set(account.influencer_id, list);
  }

  const vendors = (vendorsResult.data ?? []).map((row) => {
    const v = row as unknown as {
      id: string;
      campaign_line_id: string | null;
      influencer_id: string;
      status: string;
      agreed_fee: number;
      currency: string;
      deliverable_count: number;
      invited_at: string | null;
      confirmed_at: string | null;
      influencer: {
        id: string;
        document_number: string;
        display_name: string;
      } | null;
      line: { document_number: string } | null;
    };
    return {
      id: v.id,
      campaign_line_id: v.campaign_line_id,
      line_document_number:
        v.line?.document_number ??
        (v.campaign_line_id ? lineDocMap.get(v.campaign_line_id) ?? null : null),
      influencer_id: v.influencer_id,
      influencer_name: v.influencer?.display_name ?? "Unknown",
      influencer_document_number: v.influencer?.document_number ?? "",
      status: v.status,
      agreed_fee: Number(v.agreed_fee),
      currency: v.currency,
      deliverable_count: v.deliverable_count,
      vendor_payment_status: (v as { vendor_payment_status?: string | null })
        .vendor_payment_status ?? null,
      platforms: accountsByInfluencer.get(v.influencer_id) ?? [],
      invited_at: v.invited_at,
      confirmed_at: v.confirmed_at,
    };
  });

  const influencersByLine = new Map<string, number>();
  const vendorFeesByLine = new Map<string, number>();
  const vendorByLine = new Map<
    string,
    { id: string; vendor_payment_status: string | null }
  >();
  for (const vendor of vendors) {
    if (vendor.campaign_line_id) {
      influencersByLine.set(
        vendor.campaign_line_id,
        (influencersByLine.get(vendor.campaign_line_id) ?? 0) + 1
      );
      vendorFeesByLine.set(
        vendor.campaign_line_id,
        (vendorFeesByLine.get(vendor.campaign_line_id) ?? 0) + vendor.agreed_fee
      );
      if (!vendorByLine.has(vendor.campaign_line_id)) {
        vendorByLine.set(vendor.campaign_line_id, {
          id: vendor.id,
          vendor_payment_status: vendor.vendor_payment_status ?? null,
        });
      }
    }
  }

  const invoices = (invoicesResult.data ?? []).map((inv) => {
    const row = inv as unknown as {
      id: string;
      document_number: string;
      status: string;
      regeneration_status?: string | null;
      issue_date: string;
      due_date: string | null;
      total: number;
      amount_paid: number;
      currency: string;
    };
    const total = Number(row.total);
    const amountPaid = Number(row.amount_paid);
    return {
      id: row.id,
      document_number: row.document_number,
      status: row.status,
      regeneration_status: row.regeneration_status ?? null,
      issue_date: row.issue_date,
      due_date: row.due_date,
      total,
      amount_paid: amountPaid,
      outstanding: Math.max(0, total - amountPaid),
      currency: row.currency,
    };
  });

  let payments: CampaignWorkspace["payments"] = [];
  if (invoices.length > 0) {
    const invoiceIds = invoices.map((i) => i.id);
    const invoiceDocMap = new Map(invoices.map((i) => [i.id, i.document_number]));
    payments = await fetchPaymentsForInvoiceIds(supabase, invoiceIds, invoiceDocMap);
  }

  // Invoice / view CCY is the campaign header currency (editable like quotation CCY).
  // Brand currency remains the create-time default only — it must not override display.
  const headerCurrency = header as unknown as HeaderWithRelations;
  const workspaceCurrency =
    headerCurrency.currency_code?.trim().toUpperCase() ||
    headerCurrency.brand?.currency_code?.trim().toUpperCase() ||
    "EGP";

  const revenueShare = readRevenueShare(headerCurrency.metadata);
  const currenciesNeeded = new Set<string>([workspaceCurrency]);
  if (revenueShare) currenciesNeeded.add(revenueShare.currency);
  for (const line of lines) {
    const lineCcy = (line.currency_code || workspaceCurrency).trim().toUpperCase();
    currenciesNeeded.add(lineCcy || workspaceCurrency);
    const costCcy = (
      line.cost_received_currency ||
      line.currency_code ||
      workspaceCurrency
    )
      .trim()
      .toUpperCase();
    currenciesNeeded.add(costCcy || workspaceCurrency);
  }
  for (const invoice of invoices) currenciesNeeded.add(invoice.currency.trim().toUpperCase());
  for (const io of vendorIos ?? []) currenciesNeeded.add(io.currency_code);
  for (const payment of payments) currenciesNeeded.add(payment.currency);
  const campaignFxRates = readCampaignFxRates(headerCurrency.metadata);
  for (const code of Object.keys(campaignFxRates)) currenciesNeeded.add(code);
  const rateToEgpByCurrency = new Map<string, number>();
  await Promise.all(
    [...currenciesNeeded].map(async (code) => {
      rateToEgpByCurrency.set(code, campaignFxRates[code] ?? await resolveRateToEgp(supabase, code));
    })
  );
  const { directRates: systemDirectRates } = await resolveQuotationDisplayRates(supabase, workspaceCurrency);
  const directRates = applyCampaignFxRates(campaignFxRates, workspaceCurrency, rateToEgpByCurrency, systemDirectRates);
  const displayFinancials = aggregateCampaignDisplayFinancials({
    lines,
    displayCurrency: workspaceCurrency,
    rateToEgpByCurrency, directRates,
  });

  const workspaceLines = lines.map((line) => {
    const revenue = Number(line.revenue);
    const cost = Number(line.cost);
    const revenueBeforeVat = Number(line.revenue_before_vat ?? revenue);
    const usageRightsAmount = Number(line.usage_rights_amount ?? 0);
    const usageRightsCost = Number(line.usage_rights_cost ?? 0);
    const agencyFeePercent = Number(line.agency_fee_percent ?? 0);
    const agencyFeeAmount = Number(line.agency_fee_amount ?? 0);
    const costBeforeVat = Number(line.cost_before_vat ?? cost);
    const commercial = rollupLineClientCommercial({
      revenueBeforeVat,
      usageRightsAmount,
      usageRightsCost,
      agencyFeePercent,
      agencyFeeAmount,
      costBeforeVat,
    });
    const gp = commercial.gp;
    const poAmount = Number(line.po_amount);
    const poConsumed = commercial.billableBase;
    const vendorFees = vendorFeesByLine.get(line.id) ?? 0;
    const assignment = parseLineAssignment(line.metadata);
    const platformSummary = assignment
      ? assignment.platforms
          .map((p) => platformLabel(p.platform))
          .join(", ")
      : null;

    const vendorLink = vendorByLine.get(line.id);
    const influencerId = assignment?.influencer_id ?? null;
    const creatorPlatformAccounts = influencerId
      ? (accountsByInfluencer.get(influencerId) ?? [])
      : [];
    const primaryPlatform =
      assignment?.platforms[0]?.platform ?? line.platform ?? null;
    const canonicalCreator = influencerId ? canonicalCreators.byInfluencerId.get(influencerId) : null;
    const canonicalAvatar = canonicalCreator?.primaryAvatarUrl ?? canonicalCreator?.profile_image_url ?? null;
    const avatarFields =
      canonicalCreator ? {
        creator_profile_image_url: canonicalAvatar,
        influencer_avatar_url: canonicalAvatar,
        creator_avatar_url: canonicalAvatar,
      } : influencerId != null
        ? resolveInfluencerAvatarFieldsFromMeta(
            influencerAvatarMeta,
            influencerId,
            primaryPlatform
          )
        : {
            creator_profile_image_url: null,
            influencer_avatar_url: null,
            creator_avatar_url: null,
          };

    return {
      id: line.id,
      document_number: line.document_number,
      went_live_date: typeof (line.metadata as Record<string, unknown>)?.went_live_date === "string" ? String((line.metadata as Record<string, unknown>).went_live_date) : null,
      name: line.name,
      description: line.description?.trim() || null,
      usage_period: readAssignmentUsagePeriod(line.metadata),
      ...readFreeClientPrice(line.metadata),
      status: line.status,
      assignment_status:
        (line.assignment_status as CampaignLineWorkspace["assignment_status"]) ??
        "draft",
      platform: line.platform,
      influencer_id: assignment?.influencer_id ?? null,
      influencer_name: canonicalCreator?.display_name ?? assignment?.influencer_name ?? null,
      creator_profile_image_url: avatarFields.creator_profile_image_url,
      influencer_avatar_url: avatarFields.influencer_avatar_url,
      creator_avatar_url: avatarFields.creator_avatar_url,
      platform_summary: platformSummary,
      deliverable_count: assignment
        ? countLineDeliverables(assignment.platforms)
        : 0,
      influencer_count: influencersByLine.get(line.id) ?? 0,
      campaign_influencer_id: vendorLink?.id ?? null,
      vendor_payment_status:
        (vendorLink?.vendor_payment_status as CampaignLineWorkspace["vendor_payment_status"]) ??
        null,
      revenue,
      cost,
      revenue_before_vat: revenueBeforeVat,
      usage_rights_amount: usageRightsAmount,
      usage_rights_cost: usageRightsCost,
      agency_fee_percent: agencyFeePercent,
      agency_fee_amount: agencyFeeAmount,
      revenue_vat_percent: Number(line.revenue_vat_percent ?? 0),
      revenue_vat_amount: assignmentClientBilling({ ...line, revenue_before_vat: revenueBeforeVat }).vatAmount,
      revenue_after_vat: assignmentClientBilling({ ...line, revenue_before_vat: revenueBeforeVat }).totalBilling,
      revenue_vat_exempt: line.revenue_vat_exempt ?? false,
      fx_cost_revenue_cross_rate: line.fx_cost_revenue_cross_rate ?? null,
      cost_fx_override: line.cost_fx_override ?? null,
      revenue_fx_override: line.revenue_fx_override ?? null,
      cost_received: Number(line.cost_received ?? line.cost_before_vat ?? cost),
      cost_received_currency:
        line.cost_received_currency ??
        line.fx_from_currency ??
        line.currency_code,
      cost_before_vat: costBeforeVat,
      cost_vat_percent: Number(line.cost_vat_percent ?? 0),
      cost_vat_amount: Number(line.cost_vat_amount ?? 0),
      cost_after_vat: Number(line.cost_after_vat ?? cost),
      cost_vat_exempt: line.cost_vat_exempt ?? false,
      vat_locked: line.vat_locked ?? false,
      gp,
      margin_percent: commercial.marginPercent,
      po_amount: poAmount,
      po_consumed: poConsumed,
      remaining_po: Number(line.remaining_po),
      po_over_consumed: poConsumed > poAmount && poAmount > 0,
      billing_status: line.billing_status ?? "draft",
      operational_status:
        (line.operational_status as CampaignLineWorkspace["operational_status"]) ?? "draft",
      vendor_io_id: line.vendor_io_id ?? null,
      vendor_io_reopen_eligible: vendorIoReopenChecks.get(line.vendor_io_id ?? "")?.eligible ?? false,
      vendor_io_pending_regeneration: Boolean((line.metadata as Record<string, unknown> | null)?.pending_vendor_io_id),
      vendor_io_reopen_reason: vendorIoReopenChecks.get(line.vendor_io_id ?? "")?.reason ?? null,
      active_vendor_io_id: line.vendor_io_id
        ? (activeVendorIoLinkMap.get(line.vendor_io_id) ?? null)
        : null,
      vendor_io_document_number: line.vendor_io_id
        ? (activeVendorIoDocMap.get(line.vendor_io_id) ??
          vendorIoDocById.get(line.vendor_io_id) ??
          null)
        : null,
      accounting_posted: postedLineIds.has(line.id),
      invoice_budget_editable: budgetLineIds.has(line.id),
      revenue_locked: postedLineIds.has(line.id) || (line.revenue_locked ?? false),
      commercial_client_locked: postedLineIds.has(line.id) || (documentLockMap.get(line.id)?.client_locked ?? true),
      commercial_cost_locked: postedLineIds.has(line.id) || (documentLockMap.get(line.id)?.cost_locked ?? true),
      cost_locked: postedLineIds.has(line.id) || (documentLockMap.get(line.id)?.cost_locked ?? true),
      vendor_assignment_locked: postedLineIds.has(line.id) || (line.vendor_assignment_locked ?? false),
      finance_override_until: line.finance_override_until ?? null,
      invoice_id: line.invoice_id ?? null,
      payment_status: deriveLinePaymentStatus(cost, vendorFees),
      currency_code: line.currency_code,
      start_date: line.start_date,
      end_date: line.end_date,
      assignment,
      creator_platform_accounts: creatorPlatformAccounts,
    };
  });

  const revenue = displayFinancials.revenue;
  const cost = displayFinancials.cost;
  const revenueShareValue = revenueShareAmount(revenueShare, revenue, workspaceCurrency, rateToEgpByCurrency, directRates);
  const revenueShareEgp = revenueShareAmount(revenueShare, displayFinancials.revenue_egp, "EGP", rateToEgpByCurrency);
  const gp = Math.round((displayFinancials.gp - revenueShareValue) * 100) / 100;
  const invoiceDisplayAmount = (amount: number, currency: string) => creatorFxAmount(amount, { from: currency.trim().toUpperCase(), to: workspaceCurrency, sourceRateToEgp: 1, targetRateToEgp: 1, directRates });
  const billingOutstanding = invoices.reduce((s, i) => s + invoiceDisplayAmount(i.outstanding, i.currency), 0);
  const collected = invoices.reduce((s, i) => s + invoiceDisplayAmount(i.amount_paid, i.currency), 0);

  const deliverables = (deliverablesResult.data ?? []).map((row) => {
    const d = row as unknown as {
      id: string;
      document_number: string;
      deliverable_type: string;
      title: string;
      status: string;
      platform: string | null;
      due_date: string | null;
      submitted_at: string | null;
      approved_at: string | null;
      published_at: string | null;
      content_url: string | null;
      metrics: Record<string, unknown>;
      influencer: { display_name: string } | null;
    };
    return {
      id: d.id,
      document_number: d.document_number,
      deliverable_type: d.deliverable_type,
      title: d.title,
      status: d.status,
      display_status: mapDeliverableDisplayStatus(d.status),
      influencer_name: d.influencer?.display_name ?? "Unknown",
      platform: d.platform,
      due_date: d.due_date,
      submitted_at: d.submitted_at,
      approved_at: d.approved_at,
      published_at: d.published_at,
      content_url: d.content_url,
      metrics: d.metrics ?? {},
    };
  });

  const filteredApprovals = approvalsResult.data ?? [];

  const filteredAudit = auditResult.data ?? [];

  const actorIds = [
    ...new Set(
      filteredAudit
        .map((log) => (log as { actor_id?: string | null }).actor_id)
        .filter((id): id is string => Boolean(id))
    ),
  ];

  let profileMap = new Map<string, { id: string; full_name: string | null; email: string }>();
  if (actorIds.length > 0) {
    profileMap = await fetchProfileNamesByIds(supabase, actorIds);
  }

  const approvals = filteredApprovals.map((row) => {
    const a = row as unknown as {
      id: string;
      document_number: string;
      entity_type: string;
      title: string;
      status: string;
      due_at: string | null;
      decided_at: string | null;
      assignee: { full_name: string | null; email: string } | null;
    };
    return {
      id: a.id,
      document_number: a.document_number,
      entity_type: a.entity_type,
      title: a.title,
      status: a.status,
      assigned_to_name: a.assignee?.full_name ?? a.assignee?.email ?? null,
      due_at: a.due_at,
      decided_at: a.decided_at,
    };
  });

  // Hard progression blockers + soft ops/finance alerts.
  // Soft alerts remain visible in Decision Center as operational_attention only —
  // signalsFromCampaignWorkspace excludes them from blockerCount so they never
  // short-circuit the process cue after Client IO approval.
  const blockers: string[] = [];
  if (approvals.some((a) => a.status === "pending" || a.status === "in_review")) {
    blockers.push("Pending approvals require action");
  }
  if (deliverables.some((d) => d.display_status === "rejected")) {
    blockers.push("Rejected deliverables need revision");
  }
  if (billingOutstanding > 0) {
    blockers.push("Outstanding client billing");
  }
  if (workspaceLines.some((l) => l.assignment_status === "awaiting_content")) {
    blockers.push("Creator content pending submission");
  }
  if (workspaceLines.some((l) => l.vendor_payment_status === "unpaid" && l.cost > 0)) {
    blockers.push("Creator payouts outstanding");
  }

  const headerRow = header as unknown as HeaderWithRelations & {
    client: { country: string | null } | null;
    po_number?: string | null;
    po_currency?: string | null;
    po_exchange_rate?: number | null;
    po_amount_original?: number;
    po_amount_campaign_currency?: number;
    po_consumed_amount?: number;
    po_remaining_amount?: number;
    po_remaining_percent?: number | null;
    po_status?: PoStatus;
    po_expiry_date?: string | null;
    po_override_approved?: boolean;
    po_override_reason?: string | null;
    fx_snapshot_at?: string | null;
  };
  // Canonical country resolution — the old slice(0,2) worked for "Egypt"→"EG"
  // by luck and produced wrong codes for names like "United Arab Emirates"→"UN"
  // (silently selecting the wrong VAT rate). Unresolvable values become null so
  // the VAT lookup falls back to its default instead of a false match.
  const resolvedClientCountry = resolveCountryCode(headerRow.client?.country);
  const clientCountryCode = /^[A-Z]{2}$/.test(resolvedClientCountry)
    ? resolvedClientCountry
    : null;
  const defaultRevenueVatPercent = await resolveVatRateForCountry(
    supabase,
    clientCountryCode
  );
  const platform =
    typeof headerRow.metadata?.[METADATA_PLATFORM_KEY] === "string"
      ? headerRow.metadata[METADATA_PLATFORM_KEY]
      : null;
  const targetMarket = readCampaignTargetMarket(
    (headerRow.metadata as Record<string, unknown> | null) ?? null
  );

  const workspaceVendors = vendors;
  const workflowStage = deriveWorkflowStage({
    status: headerRow.status,
    lines: workspaceLines,
    invoices,
  });

  const poFxTotals = (await getCampaignPoFxTotals(supabase, [headerRow.id])).get(headerRow.id);
  if (!poFxTotals) throw new Error("Campaign PO currency totals unavailable.");
  const operationalPo = resolveFxPoSummary(poFxTotals, {
    po_status: headerRow.po_status ?? "draft", po_expiry_date: headerRow.po_expiry_date ?? null,
  });

  const poAlert = resolveWorkspacePoAlert({
    operational: operationalPo,
  });

  const clientIoSendRecipients = clientIo
    ? await getClientIoSendRecipients(clientIo.client_id)
    : [];
  const clientIoSendHistory = clientIo ? await getClientIoSendHistory(clientIo.id) : [];
  const clientIoVersions = clientIo
    ? await fetchClientIoVersionHistory(supabase, clientIo).catch(() => [])
    : [];
  const clientIoMilestones = clientIo
    ? await listClientIoMilestones(supabase, clientIo.id).catch(() => [])
    : [];

  const { data: currentProfile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .maybeSingle();
  const clientIoSenderName =
    (currentProfile as { full_name?: string | null } | null)?.full_name?.trim() ?? null;

  const linkedIntelligence = await getCampaignIntelligenceForHeader(supabase, headerRow.id);
  const intelligenceProfile = linkedIntelligence
    ? normalizeCampaignIntelligenceProfile(linkedIntelligence.profile)
    : null;
  const campaignIntelligence = linkedIntelligence
    ? {
        profileId: linkedIntelligence.id,
        title:
          linkedIntelligence.title ??
          intelligenceProfile?.campaignName ??
          intelligenceProfile?.brandName ??
          "Campaign intelligence",
        status: linkedIntelligence.status,
        requirementsSummary: intelligenceProfile
          ? formatCampaignRequirements(intelligenceProfile).slice(0, 1200)
          : null,
        searchUrl: `/discovery/search?profileId=${encodeURIComponent(linkedIntelligence.id)}`,
        libraryUrl: `/discovery/intelligence/library`,
      }
    : null;

  const { data: accountingEditLocked, error: accountingLockError } = await supabase.rpc("campaign_accounting_edit_locked" as never, { p_campaign: campaignId } as never);
  if (accountingLockError) throw new Error("Cannot verify the campaign Accounting lock. Reload before editing.");
  const workspace = {
    accounting_edit_locked: Boolean(accountingEditLocked),
    id: headerRow.id,
    document_number: headerRow.document_number,
    name: headerRow.name,
    description: headerRow.description,
    brief: campaignIntelligence?.requirementsSummary ?? headerRow.brief,
    status: headerRow.status,
    currency_code: workspaceCurrency,
    currency_pair_rates: directRates,
    currency_custom_rates: campaignFxRates,
    currency_rates: Object.fromEntries([...rateToEgpByCurrency].sort(([a], [b]) => a.localeCompare(b))),
    start_date: headerRow.start_date,
    end_date: headerRow.end_date,
    target_market: targetMarket,
    platform,
    group:
      headerRow.group ??
      (
        headerRow.client as {
          group?: { id: string; name: string; document_number: string } | null;
        } | null
      )?.group ??
      null,
    client: headerRow.client,
    brand: headerRow.brand,
    team: headerRow.team,
    account_manager: headerRow.account_manager,
    po: {
      po_number: headerRow.po_number ?? null,
      po_currency: headerRow.po_currency ?? workspaceCurrency,
      po_exchange_rate: poFxTotals.po_rate,
      po_amount_original: Number(headerRow.po_amount_original ?? 0),
      po_amount_campaign_currency: operationalPo.po_amount,
      po_consumed_amount: operationalPo.po_consumed,
      po_remaining_amount: operationalPo.po_remaining,
      po_remaining_percent: operationalPo.po_remaining_percent,
      po_status: operationalPo.po_status,
      po_expiry_date: headerRow.po_expiry_date ?? null,
      po_override_approved: headerRow.po_override_approved ?? false,
      po_override_reason: headerRow.po_override_reason ?? null,
      fx_snapshot_at: headerRow.fx_snapshot_at ?? null,
      health: operationalPo.health,
    },
    financials: {
      revenue_share: revenueShareValue,
      revenue_share_egp: revenueShareEgp,
      gp_before_revenue_share: displayFinancials.gp,
      client_cost_before_agency_fees: displayFinancials.client_cost_before_agency_fees,
      agency_fees: displayFinancials.agency_fees,
      budget: operationalPo.po_amount,
      revenue,
      cost,
      gp,
      margin_percent: revenue > 0 ? gp / revenue * 100 : 0,
      revenue_egp: displayFinancials.revenue_egp,
      cost_egp: displayFinancials.cost_egp,
      gp_egp: Math.round((displayFinancials.gp_egp - revenueShareEgp) * 100) / 100,
      fx_gain_loss: displayFinancials.fx_gain_loss,
      fx_gain_loss_egp: displayFinancials.fx_gain_loss_egp,
      display_fx_rate_to_egp: displayFinancials.display_fx_rate_to_egp,
      po_total: operationalPo.po_amount,
      remaining_po: operationalPo.po_remaining,
      po_consumed: operationalPo.po_consumed,
      po_remaining_percent: operationalPo.po_remaining_percent,
      po_status: operationalPo.po_status,
      po_health: operationalPo.health,
      po_exceeded: poAlert.po_exceeded,
      po_banner_consumed: poAlert.po_banner_consumed,
      billing_outstanding: billingOutstanding,
      collected,
    },
    workflow_stage: workflowStage,
    lines: workspaceLines,
    vendors: workspaceVendors,
    deliverables,
    assignment_deliverable_count: assignmentDeliverableCount,
    assignment_uploaded_deliverable_count: assignmentUploadedDeliverableCount,
    publication_count: publicationCount,
    invoices,
    payments,
    approvals: buildCampaignApprovalRegister(approvals, clientIo, vendorIos ?? []),
    activity: filteredAudit.slice(0, 30).map((log) => {
      const row = log as unknown as {
        id: string;
        action: string;
        entity_type: string;
        created_at: string;
        actor_id: string | null;
        metadata?: { summary?: string; label?: string; event?: string } | null;
      };
      const actor = row.actor_id ? profileMap.get(row.actor_id) : null;
      const metaSummary =
        typeof row.metadata?.summary === "string" && row.metadata.summary.trim()
          ? row.metadata.summary.trim()
          : typeof row.metadata?.label === "string" && row.metadata.label.trim()
            ? row.metadata.label.trim()
            : null;
      return {
        id: row.id,
        action: row.action,
        entity_type: row.entity_type,
        created_at: row.created_at,
        actor: actor
          ? {
              id: actor.id,
              full_name: actor.full_name,
              email: actor.email,
            }
          : null,
        summary: metaSummary ?? `${row.action} · ${row.entity_type}`,
      };
    }),
    blockers,
    client_io: clientIo,
    client_io_versions: clientIoVersions,
    client_io_milestones: clientIoMilestones,
    client_io_send_recipients: clientIoSendRecipients,
    client_io_send_history: clientIoSendHistory,
    client_io_sender_name: clientIoSenderName,
    campaign_intelligence: campaignIntelligence,
    vendor_ios: vendorIos ?? [],
    change_impact_signals: changeImpactSignals,
    vat_context: {
      client_country_code: clientCountryCode,
      default_revenue_vat_percent: defaultRevenueVatPercent,
    },
    campaign_object_id:
      (headerRow as { campaign_object_id?: string | null }).campaign_object_id ?? null,
    quotation_id: (headerRow as { quotation_id?: string | null }).quotation_id ?? null,
    shortlist_id: (headerRow as { shortlist_id?: string | null }).shortlist_id ?? null,
  };

  if (process.env.NODE_ENV === "development") {
    const arrayFields = {
      lines: workspace.lines,
      vendors: workspace.vendors,
      deliverables: workspace.deliverables,
      invoices: workspace.invoices,
      payments: workspace.payments,
      approvals: workspace.approvals,
      activity: workspace.activity,
      blockers: workspace.blockers,
      vendor_ios: workspace.vendor_ios,
    };
    for (const [field, value] of Object.entries(arrayFields)) {
      if (!Array.isArray(value)) {
        console.error("[campaign-workspace-trace] getCampaignWorkspace:non-array-field", {
          campaignId,
          field,
          valueType: typeof value,
          keys: value != null && typeof value === "object" ? Object.keys(value as object) : [],
          json: JSON.stringify(value).slice(0, 1000),
        });
        throw new Error(
          `[campaign-workspace-trace] getCampaignWorkspace: ${field} is not an array`
        );
      }
    }
    console.log("[campaign-workspace-trace] getCampaignWorkspace:ok", {
      campaignId,
      lines: workspace.lines.length,
      vendor_ios: workspace.vendor_ios.length,
      deliverables: workspace.deliverables.length,
      assignment_deliverable_count: workspace.assignment_deliverable_count,
      assignment_uploaded_deliverable_count:
        workspace.assignment_uploaded_deliverable_count,
      publication_count: workspace.publication_count,
    });
  }

  return workspace;
}

/** One-time hydrate: copy quotation service description onto lines still missing it. */
async function hydrateMissingLineDescriptionsFromQuotation(
  supabase: SupabaseClient,
  lines: LineRow[]
): Promise<void> {
  const missing = lines.filter(
    (line) =>
      !(line.description?.trim()) &&
      typeof line.source_quotation_item_id === "string" &&
      line.source_quotation_item_id.length > 0
  );
  if (missing.length === 0) return;

  const itemIds = [
    ...new Set(missing.map((line) => line.source_quotation_item_id!).filter(Boolean)),
  ];
  const { data, error } = await supabase
    .from("quotation_items")
    .select("id, service_description, deliverables")
    .in("id", itemIds);
  if (error || !data?.length) return;

  const byId = new Map(
    data.map((row) => {
      const typed = row as {
        id: string;
        service_description: string | null;
        deliverables: QuotationDeliverable[] | null;
      };
      return [
        typed.id,
        resolveQuotationServiceDescription({
          service_description: typed.service_description,
          deliverables: typed.deliverables,
        }),
      ] as const;
    })
  );

  await Promise.all(
    missing.map(async (line) => {
      const description = byId.get(line.source_quotation_item_id!);
      if (!description) return;
      line.description = description;
      const { error: updateError } = await supabase
        .from("campaign_lines")
        .update({ description } as never)
        .eq("id", line.id);
      if (updateError) {
        console.warn(
          "[campaign-workspace] hydrate description failed",
          line.id,
          updateError.message
        );
      }
    })
  );
}

