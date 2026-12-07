import { readFreeClientPrice, toggleFreeClientPrice } from "@/lib/commercial/free-client-price";
import { isDeepStrictEqual } from "node:util";
import { readCreatorFx } from "@/lib/commercial/creator-fx";
import type { SupabaseClient } from "@supabase/supabase-js";

import { assignmentCommercialChangeScope, assignmentCommercialMastersChanged } from "@/lib/assignments/assignment-commercial-masters";
import { syncCampaignInfluencerForLine } from "@/lib/campaigns/campaign-influencer-sync";
import { hasActiveFinanceOverride } from "@/lib/campaigns/finance-override";
import { DEFAULT_PLATFORM_CURRENCY } from "@/lib/master-data/default-currency";
import { resolveLineCommercialInput } from "@/lib/assignments/resolve-line-commercial-input";
import { syncAssignmentDeliverablesForLine } from "@/lib/assignments/sync-assignment-deliverables-for-line";
import { packagePlatformsToCommercialRows } from "@/lib/assignments/sync-package-deliverables";
import {
  buildVendorCostVatPayload,
  defaultCostVatPercentForVendor,
} from "@/lib/vat/line-payload";
import {
  resolveCampaignBillingVatRate,
  resolveVatRateForCountry,
} from "@/lib/vat/queries";
import { lineAssignmentPayloadSchema } from "@/lib/campaigns/schemas";
import {
  buildLineTitle,
  deriveLinePlatformField,
  LINE_ASSIGNMENT_META_KEY,
  parseLineAssignment,
  type LineInfluencerAssignment,
  type LinePlatformSelection,
} from "@/lib/campaigns/line-assignment";

import { applyCampaignMasterSyncIfLinked } from "@/lib/services/commercial/linked-commercial-gate";
import { fromCampaignRow } from "@/lib/services/commercial/field-registry";
import type { MasterCommercialValues } from "@/lib/services/commercial/types";

import {
  emptyToNull,
  resolveAssignmentCommercialBilling,
  resolveAssignmentMultiCurrencyCost,
  resolveLineVatInput,
} from "./campaign-commercial";
import {
  deleteCampaignInfluencer,
  deleteCampaignLine,
  fetchCampaignHeaderContext,
  fetchCampaignLineById,
  fetchInvoiceRegenerationStatus,
  insertCampaignLine,
  unlockCampaignLineFinanceFields,
  updateCampaignLine as updateCampaignLineRow,
} from "./repositories/campaign-repository";
import {
  deleteLegacyDeliverablesForAssignment,
  fetchInfluencerForLine,
  fetchInfluencerPlatformAccounts,
  insertLegacyDeliverablesForPlatforms,
} from "./repositories/assignment-repository";

function parseAssignmentJson(raw: string):
  | { ok: true; platforms: LinePlatformSelection[] }
  | { ok: false; message: string } {
  try {
    const parsed = lineAssignmentPayloadSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return {
        ok: false,
        message: "Invalid platform selection.",
      };
    }
    return {
      ok: true,
      platforms: parsed.data.platforms.map((p) => ({
        ...p,
        profile_url: p.profile_url ?? null,
        engagement_rate: p.engagement_rate ?? null,
        audience_country: p.audience_country ?? null,
      })),
    };
  } catch {
    return { ok: false, message: "Invalid platform selection." };
  }
}

async function syncLineDeliverables(
  supabase: SupabaseClient,
  userId: string,
  input: {
    campaignId: string;
    lineId: string;
    influencerId: string;
    assignmentId: string | null;
    platforms: LinePlatformSelection[];
    dueDate: string | null;
  }
) {
  // Legacy `deliverables` still FKs campaigns_legacy on some DBs. Assignment SSOT is
  // assignment_deliverables (synced separately). Never fail line create on legacy write.
  try {
    await deleteLegacyDeliverablesForAssignment(supabase, {
      assignmentId: input.assignmentId,
      campaignId: input.campaignId,
      influencerId: input.influencerId,
    });

    await insertLegacyDeliverablesForPlatforms(supabase, userId, {
      campaignId: input.campaignId,
      influencerId: input.influencerId,
      assignmentId: input.assignmentId,
      platforms: input.platforms,
      dueDate: input.dueDate,
    });
  } catch {
    // Soft-fail all legacy writes (enum mismatches like ig_story_set / tiktok_story,
    // FK to campaigns_legacy, etc.). Assignment SSOT is assignment_deliverables.
    return;
  }
}

export type CampaignLineMutationInput = {
  campaign_id: string;
  influencer_id: string;
  assignment_json: string;
  commercial_json?: string;
  pricing_mode: "package" | "per_deliverable";
  name?: string;
  platform?: string;
  po_amount: number;
  revenue: number;
  cost: number;
  revenue_before_vat?: number;
  cost_before_vat?: number;
  usage_rights_amount: number;
  usage_rights_cost: number;
  agency_fee_percent: number;
  revenue_vat_percent: number;
  cost_vat_percent: number;
  revenue_vat_exempt?: boolean;
  cost_vat_exempt?: boolean;
  cost_received?: number;
  cost_received_currency?: string;
  fx_rate?: number;
  cost_fx_override?: string | null;
  revenue_fx_override?: string | null;
  fx_from_currency?: string;
  fx_to_currency?: string;
  currency_code?: string;
  start_date: string | null;
  end_date: string | null;
  assignment_status: string;
  title_user_edited?: boolean;
  /** Full Description (quotation service description). */
  description?: string | null;
  /** Release 2.0 provenance — optional. */
  source_quotation_id?: string | null;
  source_quotation_item_id?: string | null;
};

export async function createCampaignLine(
  supabase: SupabaseClient,
  userId: string,
  parsed: CampaignLineMutationInput,
  options?: { lineId: string },
): Promise<{ ok: true; message: string; clientId?: string; lineId: string } | { ok: false; message: string }> {
  const assignmentResult = parseAssignmentJson(parsed.assignment_json);
  if (parsed.pricing_mode !== "per_deliverable" && !assignmentResult.ok) {
    return { ok: false, message: assignmentResult.message };
  }

  const { data: header } = await fetchCampaignHeaderContext(supabase, parsed.campaign_id);

  const { data: influencer, error: influencerError } = await fetchInfluencerForLine(
    supabase,
    parsed.influencer_id
  );

  if (influencerError || !influencer) {
    return { ok: false, message: "Influencer not found." };
  }

  const { data: platformAccounts } = await fetchInfluencerPlatformAccounts(
    supabase,
    influencer.id
  );

  const commercialResolved = resolveLineCommercialInput({
    pricing_mode: parsed.pricing_mode,
    assignment_json: parsed.assignment_json,
    commercial_json: parsed.commercial_json,
    platformAccounts: platformAccounts ?? [],
    parseAssignmentJson,
  });

  if (!commercialResolved.ok) {
    return { ok: false, message: commercialResolved.message };
  }

  const commercial = commercialResolved.value;
  const currency =
    parsed.currency_code || header?.currency_code || DEFAULT_PLATFORM_CURRENCY;
  for (const [value, sourceCurrency] of [[parsed.cost_fx_override, parsed.cost_received_currency || currency], [parsed.revenue_fx_override, currency]]) {
    if (value && readCreatorFx(value)?.from !== sourceCurrency) {
      return { ok: false, message: "The custom exchange rate is invalid or belongs to another currency." };
    }
  }
  const costFx = resolveAssignmentMultiCurrencyCost({
    ...parsed,
    currency_code: currency,
    cost: commercial.cost_before_vat || parsed.cost,
    cost_before_vat: commercial.cost_before_vat || parsed.cost_before_vat,
  });
  const commercialBilling = resolveAssignmentCommercialBilling(
    commercial,
    parsed.usage_rights_amount,
    parsed.usage_rights_cost,
    parsed.agency_fee_percent
  );
  const lineInput = {
    ...parsed,
    revenue: commercial.revenue_before_vat || parsed.revenue,
    ...costFx,
    revenue_before_vat: commercial.revenue_before_vat || parsed.revenue_before_vat,
    usage_rights_amount: commercialBilling.usage_rights_amount,
    usage_rights_cost: commercialBilling.usage_rights_cost,
    agency_fee_percent: commercialBilling.agency_fee_percent,
  };

  const { vatRate: clientVatRate } = await resolveCampaignBillingVatRate(
    supabase,
    parsed.campaign_id
  );
  const vendorCountryVatRate = await resolveVatRateForCountry(
    supabase,
    influencer.country_code
  );
  const vendorVatRate = defaultCostVatPercentForVendor({
    vat_registered: influencer.vat_registered ?? false,
    default_vat_percent: Number(influencer.default_vat_percent ?? 0),
    country_code: influencer.country_code,
    country_vat_rate: vendorCountryVatRate,
  });
  const vatPayload = resolveLineVatInput(lineInput, {
    clientVatRate,
    vendorVatRate,
    vendorVatRegistered: influencer.vat_registered ?? false,
  });

  const platforms = commercial.platforms;
  const lineTitle =
    parsed.name?.trim() || buildLineTitle(influencer.display_name, platforms);
  const platformField =
    emptyToNull(parsed.platform) ?? deriveLinePlatformField(platforms);
  const deliverableCount = commercial.deliverable_count;

  const assignmentMeta: LineInfluencerAssignment = {
    influencer_id: influencer.id,
    influencer_name: influencer.display_name,
    influencer_document_number: influencer.document_number,
    platforms,
    title_user_edited: parsed.title_user_edited ?? false,
    pricing_mode: commercial.pricing_mode,
    commercial_rows:
      commercial.commercial_rows.length > 0 ? commercial.commercial_rows : undefined,
  };

  const { data: line, error: lineError } = await insertCampaignLine(supabase, {
    ...(options?.lineId ? { id: options.lineId } : {}),
    campaign_header_id: parsed.campaign_id,
    name: lineTitle,
    description: emptyToNull(parsed.description ?? undefined),
    status: "draft",
    assignment_status: parsed.assignment_status,
    platform: platformField,
    po_amount: parsed.po_amount,
    pricing_mode: commercial.pricing_mode,
    ...vatPayload,
    cost_received: costFx.cost_received,
    cost_received_currency: costFx.cost_received_currency,
    currency_code: currency,
    base_currency: DEFAULT_PLATFORM_CURRENCY,
    cost_fx_override: parsed.cost_fx_override ?? null,
    revenue_fx_override: parsed.revenue_fx_override ?? null,
    fx_rate: costFx.fx_rate,
    fx_from_currency: costFx.fx_from_currency,
    fx_to_currency: costFx.fx_to_currency,
    fx_snapshot_at: costFx.fx_snapshot_at,
    start_date: parsed.start_date,
    end_date: parsed.end_date,
    metadata: { [LINE_ASSIGNMENT_META_KEY]: assignmentMeta, ...(costFx.cost_received_currency !== currency ? { vendor_native_cost: true } : {}) },
    source_quotation_id: parsed.source_quotation_id ?? null,
    source_quotation_item_id: parsed.source_quotation_item_id ?? null,
    created_by: userId,
  });

  if (lineError || !line) {
    if (options?.lineId && lineError?.code === "23505") {
      return { ok: false, message: "This creator is already being added or already exists in this campaign. Preview again before retrying." };
    }
    return { ok: false, message: lineError?.message ?? "Failed to create line." };
  }

  const vendorVatPayload = buildVendorCostVatPayload({
    cost_before_vat: vatPayload.cost_before_vat,
    cost_vat_percent: vatPayload.cost_vat_percent,
    cost_vat_exempt: vatPayload.cost_vat_exempt,
  });

  const vendorSync = await syncCampaignInfluencerForLine(supabase, {
    campaignId: parsed.campaign_id,
    lineId: line.id,
    influencerId: influencer.id,
    payload: {
      status: "confirmed",
      ...vendorVatPayload,
      currency,
      deliverable_count: deliverableCount,
      invited_at: new Date().toISOString(),
      confirmed_at: new Date().toISOString(),
      created_by: userId,
    },
  });

  if (vendorSync.error || !vendorSync.id) {
    await deleteCampaignLine(supabase, line.id);
    return {
      ok: false,
      message: vendorSync.error ?? "Failed to link vendor assignment.",
    };
  }

  const vendorAssignmentId = vendorSync.id;

  try {
    await syncLineDeliverables(supabase, userId, {
      campaignId: parsed.campaign_id,
      lineId: line.id,
      influencerId: influencer.id,
      assignmentId: vendorAssignmentId,
      platforms,
      dueDate: parsed.end_date ?? parsed.start_date,
    });

    await syncAssignmentDeliverablesForLine(supabase, {
      campaignHeaderId: parsed.campaign_id,
      campaignLineId: line.id,
      commercial,
      revenueBeforeVat: vatPayload.revenue_before_vat,
      costBeforeVat: vatPayload.cost_before_vat,
      usageRightsAmount: commercialBilling.usage_rights_amount,
      usageRightsCost: commercialBilling.usage_rights_cost,
      agencyFeePercent: commercialBilling.agency_fee_percent,
      dueDate: parsed.end_date ?? parsed.start_date ?? null,
      revenueVatPercent: vatPayload.revenue_vat_percent,
      revenueVatExempt: vatPayload.revenue_vat_exempt,
      costVatPercent: vatPayload.cost_vat_percent,
      costVatExempt: vatPayload.cost_vat_exempt,
    });
  } catch (e) {
    await deleteCampaignInfluencer(supabase, vendorAssignmentId);
    await deleteCampaignLine(supabase, line.id);
    return {
      ok: false,
      message: e instanceof Error ? e.message : "Failed to create deliverables.",
    };
  }

  return {
    ok: true,
    message: `Influencer assignment ${line.document_number} created.`,
    clientId: header?.client_id as string | undefined,
    lineId: line.id,
  };
}

export type UpdateCampaignLineInput = CampaignLineMutationInput & {
  line_id: string;
  free_for_client?: boolean;
  client_price_before_free?: { revenue: number; usage: number } | null;
  confirm_commercial_sync?: boolean;
  commercial_sync_idempotency_key?: string;
};

export async function updateCampaignLine(
  supabase: SupabaseClient,
  userId: string,
  parsed: UpdateCampaignLineInput,
  options: { validationOnly?: boolean } = {}
): Promise<
  | { ok: true; message: string; clientId?: string; reviseVendorIo: boolean; validatedCommercial?: MasterCommercialValues }
  | {
      ok: false;
      message: string;
      code?: string;
      commercialSync?: {
        revisionCurrent?: MasterCommercialValues;
        revisionProposed?: MasterCommercialValues;
        quotationSerial?: string | null;
        campaignDocumentNumber?: string | null;
        concurrencyToken?: string | null;
        confirmationTitle?: string;
        confirmationDescription?: string;
      };
    }
> {
  const { data: existingLine, error: lineError } = await fetchCampaignLineById(
    supabase,
    parsed.line_id,
    parsed.campaign_id
  );

  if (lineError || !existingLine) {
    return { ok: false, message: lineError?.message ?? "Line not found." };
  }

  const existingLineMeta = existingLine as {
    influencer_id?: string | null;
    revenue_locked?: boolean | null;
    cost_locked?: boolean | null;
    revenue?: number | null;
    cost?: number | null;
    revenue_before_vat?: number | null;
    cost_before_vat?: number | null;
    vat_locked?: boolean | null;
    document_number?: string | null;
    finance_override_until?: string | null;
    vendor_io_id?: string | null;
    vendor_assignment_locked?: boolean | null;
    start_date?: string | null;
    end_date?: string | null;
    metadata?: Record<string, unknown> | null;
    operational_status?: string | null;
    invoice_id?: string | null;
    source_quotation_item_id?: string | null;
    agency_fee_percent?: number | null;
    currency_code?: string | null;
    fx_rate?: number | null;
    usage_rights_amount?: number | null;
    usage_rights_cost?: number | null;
    revenue_vat_percent?: number | null;
    cost_vat_percent?: number | null;
    revenue_vat_exempt?: boolean | null;
    cost_vat_exempt?: boolean | null;
  };

  const { data: vendorLocks, error: vendorLockError } = await supabase.rpc("assignment_commercial_locks" as never, { p_lines: [parsed.line_id] } as never);
  const vendorLock = (vendorLocks as {line_id: string; cost_locked: boolean}[] | null)?.find(row => row.line_id === parsed.line_id);
  if (vendorLockError || !vendorLock) return { ok: false, message: "Cannot verify vendor payments. Refresh before editing costs." };
  existingLineMeta.cost_locked = vendorLock.cost_locked;

  const financeOverrideActive = hasActiveFinanceOverride(
    existingLineMeta.finance_override_until
  );

  const replacingCreator = Boolean(existingLineMeta.influencer_id && existingLineMeta.influencer_id !== parsed.influencer_id);
  if (replacingCreator && existingLineMeta.cost_locked && !financeOverrideActive) {
    return { ok: false, message: "Unpost this creator's cost and resolve allocated vendor payments before replacing the creator." };
  }
  if (replacingCreator && existingLineMeta.vendor_assignment_locked && !financeOverrideActive) {
    return { ok: false, message: "This creator assignment is locked by its Vendor IO. Use the existing IO revision / finance override process before replacing the creator." };
  }
  if (replacingCreator) {
    const { error: replacementIoError } = await supabase.rpc("sync_replacement_vendor_io" as never,
      { p_line: parsed.line_id, p_validate_only: true } as never);
    if (replacementIoError) return { ok: false, message: replacementIoError.message };
    const { data: lockedDeliverables, error: lockedDeliverablesError } = await supabase
      .from("assignment_deliverables").select("id").eq("campaign_line_id", parsed.line_id)
      .not("locked_at", "is", null).limit(1);
    if (lockedDeliverablesError || lockedDeliverables?.length) {
      return { ok: false, message: lockedDeliverablesError?.message ?? "This assignment still has locked deliverables. Resolve the linked invoice/IO revision before replacing its scope." };
    }
  }

  const savedFreePrice = readFreeClientPrice(existingLineMeta.metadata);
  const freePrice = parsed.free_for_client === undefined ? savedFreePrice : toggleFreeClientPrice(savedFreePrice, Number(existingLineMeta.revenue_before_vat ?? existingLineMeta.revenue ?? 0), Number(existingLineMeta.usage_rights_amount ?? 0), parsed.free_for_client);
  if (parsed.free_for_client === true && !savedFreePrice.free_for_client && parsed.client_price_before_free) freePrice.client_price_before_free = parsed.client_price_before_free;
  if (parsed.free_for_client === true) parsed = { ...parsed, revenue: 0, revenue_before_vat: 0, usage_rights_amount: 0 };
  const revenueBeforeVat = parsed.revenue_before_vat ?? parsed.revenue;
  const costBeforeVat = parsed.cost_before_vat ?? parsed.cost;
  const costVatChanged = Number(existingLineMeta.cost_vat_percent ?? 0) !== Number(parsed.cost_vat_percent)
    || Boolean(existingLineMeta.cost_vat_exempt) !== Boolean(parsed.cost_vat_exempt);
  const revenueVatChanged = Number(existingLineMeta.revenue_vat_percent ?? 0) !== Number(parsed.revenue_vat_percent)
    || Boolean(existingLineMeta.revenue_vat_exempt) !== Boolean(parsed.revenue_vat_exempt);

  if (existingLineMeta.invoice_id || existingLineMeta.vendor_io_id || existingLineMeta.metadata?.pending_vendor_io_id) {
    const clientChanged = (parsed.free_for_client !== undefined && parsed.free_for_client !== savedFreePrice.free_for_client) || revenueBeforeVat !== Number(existingLineMeta.revenue_before_vat ?? existingLineMeta.revenue)
      || Number(parsed.agency_fee_percent) !== Number(existingLineMeta.agency_fee_percent ?? 0)
      || Number(parsed.usage_rights_amount) !== Number(existingLineMeta.usage_rights_amount ?? 0)
      || revenueVatChanged || replacingCreator
      || (parsed.currency_code != null && parsed.currency_code !== existingLineMeta.currency_code)
      || (parsed.fx_rate != null && Number(parsed.fx_rate) !== Number(existingLineMeta.fx_rate ?? 1));
    if (!clientChanged && !options.validationOnly) {
    const { error } = await supabase.rpc("update_unpaid_vendor_cost" as never, {
      p_line: parsed.line_id, p_cost: costBeforeVat, p_usage_cost: parsed.usage_rights_cost,
      p_vat: parsed.cost_vat_exempt ? 0 : parsed.cost_vat_percent,
    } as never);
    return error ? { ok: false, message: error.message } : {
      ok: true, reviseVendorIo: false, message: "Vendor cost and payment balance updated. GP and margins recalculated; client invoice preserved. Generate the Vendor IO revision to finish.",
    };
    }
  }


  {
    const masterChanges: MasterCommercialValues = {
      creator_cost: costBeforeVat,
      client_revenue: revenueBeforeVat,
      cost_currency: parsed.currency_code ?? existingLineMeta.currency_code ?? "EGP",
      agency_fee_percent: parsed.agency_fee_percent,
      usage_rights_amount: parsed.usage_rights_amount,
      usage_rights_cost: parsed.usage_rights_cost,
      revenue_vat_percent: parsed.revenue_vat_percent,
      cost_vat_percent: parsed.cost_vat_percent,
      revenue_vat_exempt: parsed.revenue_vat_exempt ?? false,
      cost_vat_exempt: parsed.cost_vat_exempt ?? true,
    };
    if (parsed.fx_rate != null) masterChanges.exchange_rate = parsed.fx_rate;

    const mastersChanged = costVatChanged || revenueVatChanged ||
      Number(existingLineMeta.cost_before_vat ?? existingLineMeta.cost) !==
        Number(costBeforeVat) ||
      Number(existingLineMeta.revenue_before_vat ?? existingLineMeta.revenue) !==
        Number(revenueBeforeVat) ||
      Number(existingLineMeta.agency_fee_percent ?? 0) !==
        Number(parsed.agency_fee_percent) ||
      Number(existingLineMeta.usage_rights_amount ?? 0) !==
        Number(parsed.usage_rights_amount) ||
      Number(existingLineMeta.usage_rights_cost ?? 0) !==
        Number(parsed.usage_rights_cost) ||
      (parsed.currency_code != null &&
        parsed.currency_code !== existingLineMeta.currency_code) ||
      (parsed.fx_rate != null &&
        Number(parsed.fx_rate) !== Number(existingLineMeta.fx_rate ?? 0));

    if (mastersChanged && !options.validationOnly) {
      // Finance lock + Commercial SSOT sync (when Origin linked) — platform gateway.
      const gate = await applyCampaignMasterSyncIfLinked(supabase, {
        actorId: userId,
        assignmentId: parsed.line_id,
        changes: masterChanges,
        options: {
          confirmCommercialSync: parsed.confirm_commercial_sync,
          idempotencyKey: parsed.commercial_sync_idempotency_key,
        },
      });
      if (!gate.ok) {
        return {
          ok: false,
          message: gate.message,
          code: gate.code,
          commercialSync: gate.commercialSync ? {
            ...gate.commercialSync,
            revisionCurrent: fromCampaignRow(existingLine as unknown as Record<string, unknown>),
            revisionProposed: masterChanges,
          } : undefined,
        };
      }
    }
  }

  // Let the linked finance gate return revision context before enforcing row locks.
  if (costVatChanged && existingLineMeta.cost_locked && !financeOverrideActive && !options.validationOnly) {
    return {ok:false,message:'Cost VAT is locked. Use the existing finance override / IO revision process before changing it.'};
  }

  if (
    existingLineMeta.revenue_locked &&
    !options.validationOnly &&
    !financeOverrideActive &&
    revenueBeforeVat !== Number(existingLineMeta.revenue_before_vat ?? existingLineMeta.revenue)
  ) {
    return {
      ok: false,
      message: `Revenue is locked on ${existingLineMeta.document_number}. Request a finance override.`,
    };
  }

  if (
    existingLineMeta.cost_locked &&
    !options.validationOnly &&
    !financeOverrideActive &&
    costBeforeVat !== Number(existingLineMeta.cost_before_vat ?? existingLineMeta.cost)
  ) {
    return {
      ok: false,
      message: `Cost is locked on ${existingLineMeta.document_number}. Request a finance override.`,
    };
  }

  const assignmentResult = parseAssignmentJson(parsed.assignment_json);
  if (parsed.pricing_mode !== "per_deliverable" && !assignmentResult.ok) {
    return { ok: false, message: assignmentResult.message };
  }

  // Independent reads share one network wait; validation still precedes writes.
  const [{ data: influencer }, { data: platformAccounts }, { data: header }, { vatRate: clientVatRate }] = await Promise.all([
    fetchInfluencerForLine(supabase, parsed.influencer_id),
    fetchInfluencerPlatformAccounts(supabase, parsed.influencer_id),
    fetchCampaignHeaderContext(supabase, parsed.campaign_id),
    resolveCampaignBillingVatRate(supabase, parsed.campaign_id),
  ]);

  if (!influencer) {
    return { ok: false, message: "Influencer not found." };
  }

  let commercialResolved = resolveLineCommercialInput({
    pricing_mode: parsed.pricing_mode,
    assignment_json: parsed.assignment_json,
    commercial_json: parsed.commercial_json,
    platformAccounts: platformAccounts ?? [],
    parseAssignmentJson,
  });

  if (!commercialResolved.ok && parsed.pricing_mode === "per_deliverable" && !replacingCreator) {
    const assignment = parseLineAssignment(existingLineMeta.metadata);
    if (assignment?.platforms?.length) {
      const synthesizedRows = packagePlatformsToCommercialRows(assignment.platforms, {
        totalRevenueBeforeVat: revenueBeforeVat,
        totalCostBeforeVat: costBeforeVat,
        dueDate: parsed.end_date ?? parsed.start_date ?? null,
      });
      if (synthesizedRows.length > 0) {
        commercialResolved = resolveLineCommercialInput({
          pricing_mode: "per_deliverable",
          assignment_json: parsed.assignment_json,
          commercial_json: JSON.stringify(synthesizedRows),
          platformAccounts: platformAccounts ?? [],
          parseAssignmentJson,
        });
      }
    }
  }

  if (!commercialResolved.ok) {
    return { ok: false, message: commercialResolved.message };
  }

  const commercial = commercialResolved.value;

  if (replacingCreator && commercial.platforms.some(platform =>
    !(platform.platform === "other" && platform.account_id === "" && platform.deliverables.every(type => type === "other_service")) &&
    !(platformAccounts ?? []).some(account => account.id === platform.account_id && account.platform === platform.platform)
  )) {
    return { ok: false, message: "The assignment contains an account that does not belong to the replacement creator. Reload the creator and try again." };
  }

  const currency =
    parsed.currency_code || header?.currency_code || DEFAULT_PLATFORM_CURRENCY;
  const costFx = resolveAssignmentMultiCurrencyCost({
    ...parsed,
    currency_code: currency,
    cost: commercial.cost_before_vat || parsed.cost,
    cost_before_vat: commercial.cost_before_vat || parsed.cost_before_vat,
  });
  const commercialBilling = resolveAssignmentCommercialBilling(
    commercial,
    parsed.usage_rights_amount,
    parsed.usage_rights_cost,
    parsed.agency_fee_percent
  );
  const lineInput = {
    ...parsed,
    revenue: commercial.revenue_before_vat || parsed.revenue,
    ...costFx,
    revenue_before_vat: commercial.revenue_before_vat || parsed.revenue_before_vat,
    usage_rights_amount: commercialBilling.usage_rights_amount,
    usage_rights_cost: commercialBilling.usage_rights_cost,
    agency_fee_percent: commercialBilling.agency_fee_percent,
  };

  const vendorCountryVatRate = await resolveVatRateForCountry(
    supabase,
    influencer.country_code
  );
  const vendorVatRate = defaultCostVatPercentForVendor({
    vat_registered: influencer.vat_registered ?? false,
    default_vat_percent: Number(influencer.default_vat_percent ?? 0),
    country_code: influencer.country_code,
    country_vat_rate: vendorCountryVatRate,
  });
  const vatPayload = resolveLineVatInput(lineInput, {
    clientVatRate,
    vendorVatRate,
    vendorVatRegistered: influencer.vat_registered ?? false,
  });

  const platforms = commercial.platforms;
  const lineTitle =
    parsed.name?.trim() || buildLineTitle(influencer.display_name, platforms);
  const platformField =
    emptyToNull(parsed.platform) ?? deriveLinePlatformField(platforms);
  const deliverableCount = commercial.deliverable_count;

  const assignmentMeta: LineInfluencerAssignment = {
    influencer_id: influencer.id,
    influencer_name: influencer.display_name,
    influencer_document_number: influencer.document_number,
    platforms,
    title_user_edited: parsed.title_user_edited ?? false,
    pricing_mode: commercial.pricing_mode,
    commercial_rows:
      commercial.commercial_rows.length > 0 ? commercial.commercial_rows : undefined,
  };

  // Revision preflight must resolve the same accounts, scope, VAT and amounts as
  // a real save, without writing masters, assignments, deliverables or documents.
  if (options.validationOnly) {
    return { ok: true, message: "Assignment validated", reviseVendorIo: false,
      validatedCommercial: {
        creator_cost: vatPayload.cost_before_vat,
        client_revenue: vatPayload.revenue_before_vat,
        cost_currency: currency,
        agency_fee_percent: commercialBilling.agency_fee_percent,
        usage_rights_amount: commercialBilling.usage_rights_amount,
        usage_rights_cost: commercialBilling.usage_rights_cost,
        revenue_vat_percent: vatPayload.revenue_vat_percent,
        cost_vat_percent: vatPayload.cost_vat_percent,
        revenue_vat_exempt: vatPayload.revenue_vat_exempt,
        cost_vat_exempt: vatPayload.cost_vat_exempt,
        ...(parsed.fx_rate != null ? { exchange_rate: parsed.fx_rate } : {}),
      },
    };
  }

  const { error } = await updateCampaignLineRow(supabase, parsed.line_id, parsed.campaign_id, {
    name: lineTitle,
    ...(parsed.description !== undefined ? { description: emptyToNull(parsed.description ?? undefined) } : {}),
    assignment_status: parsed.assignment_status,
    platform: platformField,
    po_amount: parsed.po_amount,
    pricing_mode: commercial.pricing_mode,
    ...vatPayload,
    cost_received: costFx.cost_received,
    cost_received_currency: costFx.cost_received_currency,
    currency_code: currency,
    fx_rate: costFx.fx_rate,
    fx_from_currency: costFx.fx_from_currency,
    fx_to_currency: costFx.fx_to_currency,
    fx_snapshot_at: costFx.fx_snapshot_at,
    start_date: parsed.start_date,
    end_date: parsed.end_date,
    metadata: {
      ...((existingLineMeta.metadata as Record<string, unknown>) ?? {}),
      ...(costFx.cost_received_currency !== currency && !existingLineMeta.vendor_io_id && !existingLineMeta.metadata?.pending_vendor_io_id ? { vendor_native_cost: true } : {}),
      free_for_client: freePrice.free_for_client && revenueBeforeVat === 0 && parsed.usage_rights_amount === 0,
      client_price_before_free: freePrice.client_price_before_free,
      [LINE_ASSIGNMENT_META_KEY]: assignmentMeta,
    },
  });

  if (error) {
    return { ok: false, message: error.message };
  }

  const canSyncAssignment =
    !existingLineMeta.vendor_assignment_locked || financeOverrideActive;

  const previousAssignment = parseLineAssignment(existingLineMeta.metadata);
  const vatOnlyChange = costVatChanged && !revenueVatChanged
    && isDeepStrictEqual(
      (previousAssignment?.platforms ?? []).map(({ platform, deliverables }) => ({ platform, deliverables })),
      platforms.map(({ platform, deliverables }) => ({ platform, deliverables }))
    )
    && isDeepStrictEqual(previousAssignment?.commercial_rows ?? [], commercial.commercial_rows)
    && previousAssignment?.pricing_mode === commercial.pricing_mode
    && existingLineMeta.currency_code === currency
    && (existingLineMeta.start_date ?? null) === (parsed.start_date ?? null)
    && (existingLineMeta.end_date ?? null) === (parsed.end_date ?? null)
    && !assignmentCommercialMastersChanged(existingLineMeta, {
      revenue_before_vat: vatPayload.revenue_before_vat, cost_before_vat: vatPayload.cost_before_vat,
      agency_fee_percent: commercialBilling.agency_fee_percent, usage_rights_amount: commercialBilling.usage_rights_amount,
      usage_rights_cost: commercialBilling.usage_rights_cost,
    });
  // Cost VAT is propagated in-place by the database; never rebuild live deliverables for a tax correction.
  const assignmentScopeChanged = replacingCreator || !isDeepStrictEqual(
    (previousAssignment?.platforms ?? []).map(({ platform, deliverables }) => ({ platform, deliverables })),
    platforms.map(({ platform, deliverables }) => ({ platform, deliverables }))
  ) || (previousAssignment?.pricing_mode ?? "package") !== commercial.pricing_mode
    || (commercial.pricing_mode === "per_deliverable" &&
      !isDeepStrictEqual(previousAssignment?.commercial_rows ?? [], commercial.commercial_rows));
  const commercialScope = assignmentCommercialChangeScope(existingLineMeta, {
    ...vatPayload, currency_code: currency,
    agency_fee_percent: commercialBilling.agency_fee_percent,
    usage_rights_amount: commercialBilling.usage_rights_amount,
    usage_rights_cost: commercialBilling.usage_rights_cost,
  });
  // Dates, names and operational status must not redistribute already-invoiced ads.
  if (canSyncAssignment && !vatOnlyChange &&
      (assignmentScopeChanged || commercialScope.client || commercialScope.vendor)) {
    const vendorVatPayload = buildVendorCostVatPayload({
      cost_before_vat: vatPayload.cost_before_vat,
      cost_vat_percent: vatPayload.cost_vat_percent,
      cost_vat_exempt: vatPayload.cost_vat_exempt,
    });

    const vendorSync = await syncCampaignInfluencerForLine(supabase, {
      campaignId: parsed.campaign_id,
      lineId: parsed.line_id,
      influencerId: influencer.id,
      payload: {
        status: "confirmed",
        ...vendorVatPayload,
        currency,
        deliverable_count: deliverableCount,
        confirmed_at: new Date().toISOString(),
      },
    });

    if (vendorSync.error || !vendorSync.id) {
      return {
        ok: false,
        message: vendorSync.error ?? "Failed to sync vendor assignment.",
      };
    }

    const assignmentId = vendorSync.id;

    await syncLineDeliverables(supabase, userId, {
      campaignId: parsed.campaign_id,
      lineId: parsed.line_id,
      influencerId: influencer.id,
      assignmentId,
      platforms,
      dueDate: parsed.end_date ?? parsed.start_date,
    });

    await syncAssignmentDeliverablesForLine(supabase, {
      campaignHeaderId: parsed.campaign_id,
      campaignLineId: parsed.line_id,
      replaceScope: replacingCreator,
      commercial,
      revenueBeforeVat: vatPayload.revenue_before_vat,
      costBeforeVat: vatPayload.cost_before_vat,
      usageRightsAmount: commercialBilling.usage_rights_amount,
      usageRightsCost: commercialBilling.usage_rights_cost,
      agencyFeePercent: commercialBilling.agency_fee_percent,
      dueDate: parsed.end_date ?? parsed.start_date ?? null,
      revenueVatPercent: vatPayload.revenue_vat_percent,
      revenueVatExempt: vatPayload.revenue_vat_exempt,
      costVatPercent: vatPayload.cost_vat_percent,
      costVatExempt: vatPayload.cost_vat_exempt,
    });
  }

  const documentScope = assignmentCommercialChangeScope(existingLineMeta, {
    ...vatPayload,
    currency_code: currency,
    agency_fee_percent: commercialBilling.agency_fee_percent,
    usage_rights_amount: commercialBilling.usage_rights_amount,
    usage_rights_cost: commercialBilling.usage_rights_cost,
  });

  const { findVendorIoAmountDriftForCampaign } = await import(
    "@/lib/io/vendor-io-amount-drift"
  );
  const amountDrift =
    Boolean(existingLineMeta.vendor_io_id) &&
    (
      await findVendorIoAmountDriftForCampaign(supabase, parsed.campaign_id, [
        parsed.line_id,
      ])
    ).length > 0;

  let vendorIoRevisionAllowed = !existingLineMeta.invoice_id || financeOverrideActive;
  if (!vendorIoRevisionAllowed && existingLineMeta.invoice_id) {
    const { data: linkedInvoice } = await fetchInvoiceRegenerationStatus(
      supabase,
      existingLineMeta.invoice_id
    );
    vendorIoRevisionAllowed =
      (linkedInvoice as { regeneration_status: string | null } | null)
        ?.regeneration_status === "pending_regeneration";
  }

  const { data: issuedClientIos } = await supabase
    .from("client_ios")
    .select("id, status, sent_at")
    .eq("campaign_header_id", parsed.campaign_id)
    .eq("is_superseded", false)
    .in("status", ["sent", "under_client_review", "approved", "rejected"]);

  const hasIssuedClientIo = (issuedClientIos ?? []).some((row) => {
    const typed = row as { status: string; sent_at: string | null };
    return (
      typed.status === "sent" ||
      typed.status === "under_client_review" ||
      typed.status === "approved" ||
      typed.status === "rejected" ||
      Boolean(typed.sent_at)
    );
  });

  if (replacingCreator) {
    const { error: replacementIoError } = await supabase.rpc("sync_replacement_vendor_io" as never,
      { p_line: parsed.line_id, p_validate_only: false } as never);
    if (replacementIoError) return { ok: false, message: `Replacement IO could not be prepared: ${replacementIoError.message}` };
  }

  // Enterprise Document Lifecycle: issued documents become Revision Required
  // with a reason code. Never silently mutate or auto-create a new version.
  // AF% / UR changes are treated the same as client amount (revenue) changes.
  const shouldMarkRevisionRequired = Boolean(
    (existingLineMeta.vendor_io_id &&
      vendorIoRevisionAllowed &&
      (amountDrift ||
        (documentScope.vendor &&
          (financeOverrideActive || !existingLineMeta.invoice_id)))) ||
      (hasIssuedClientIo && (documentScope.client || replacingCreator)) ||
      (replacingCreator && existingLineMeta.vendor_io_id && vendorIoRevisionAllowed)
  );

  let markedRevisionRequired = false;
  let changedDocumentLabels = "";
  if (shouldMarkRevisionRequired) {
    const { applyBusinessChangeImpact } = await import("@/lib/change-impact/apply");
    const costChanged = costVatChanged ||
      Number(existingLineMeta.cost_before_vat ?? existingLineMeta.cost) !==
      Number(costBeforeVat);
    const reasonCode = replacingCreator
      ? ("creator_replaced" as const)
      : costChanged
      ? ("creator_price_changed" as const)
      : ("commercial_correction" as const);
    const reasonDetail = replacingCreator
      ? "Creator replaced on the assignment after document issuance. Review the creator and retained commercial terms in an amendment."
      : costChanged
      ? (costVatChanged ? "Creator cost VAT changed after document issuance." : "Creator price changed after document issuance.")
      : "Commercial correction after invoice un-generate.";

    const impactResult = await applyBusinessChangeImpact(supabase, {
      eventType: replacingCreator
        ? "creator_replaced"
        : costChanged
        ? "creator_price_updated"
        : "manual_mark_revision_required",
      reasonCode,
      reasonDetail,
      campaignHeaderId: parsed.campaign_id,
      entityType: "campaign_line",
      entityId: parsed.line_id,
      actorId: userId,
      vendorIoIds: existingLineMeta.vendor_io_id
        ? [existingLineMeta.vendor_io_id]
        : undefined,
      campaignLineIds: [parsed.line_id],
      documentScope: { client: documentScope.client || replacingCreator, vendor: !replacingCreator && Boolean(existingLineMeta.vendor_io_id) && vendorIoRevisionAllowed && (documentScope.vendor || amountDrift) },
      estimatedImpact: {
        amountDelta:
          Number(costBeforeVat) -
          Number(existingLineMeta.cost_before_vat ?? existingLineMeta.cost ?? 0),
        currencyCode: currency,
        note: reasonDetail,
      },
      payload: {
        line_id: parsed.line_id,
        vendor_io_id: existingLineMeta.vendor_io_id,
        amount_drift: amountDrift,
        ...(replacingCreator ? { previous_influencer_id: existingLineMeta.influencer_id, influencer_id: influencer.id } : {}),
      },
    });

    if (!impactResult.ok) {
      return {
        ok: false,
        message:
          impactResult.error ??
          "Failed to assess business change impact after commercial update.",
      };
    }

    changedDocumentLabels = [...new Set(impactResult.assessment.lifecycleReactions.map((reaction) => reaction.documentType === "client_io" ? "Client IO" : "Vendor IO"))].join(" and ");
    markedRevisionRequired =
      impactResult.assessment.lifecycleReactions.length > 0;
    if (markedRevisionRequired && !replacingCreator) {
      await unlockCampaignLineFinanceFields(supabase, parsed.line_id);
    }
  }

  return {
    ok: true,
    message: replacingCreator
      ? "Creator and deliverables replaced. The current Vendor IO uses the replacement creator and requires review before sending."
      : markedRevisionRequired
      ? `Assignment updated. ${changedDocumentLabels} requires revision. Review the affected document before sending an update.`
      : "Influencer assignment updated.",
    clientId: header?.client_id as string | undefined,
    reviseVendorIo: markedRevisionRequired,
  };
}
