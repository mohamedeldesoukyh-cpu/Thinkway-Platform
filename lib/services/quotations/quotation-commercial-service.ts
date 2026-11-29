import { readCreatorFx, creatorFxAmount } from "@/lib/commercial/creator-fx";
import type { SupabaseClient } from "@supabase/supabase-js";

import { syncQuotationChangeToShortlist } from "@/lib/commercial-sync/engine";
import { resolveRateToEgp } from "@/lib/commercial/fx-server";
import { normalizeCommercialLine, computeQuotationTotals } from "@/lib/commercial/quotation-engine";
import { applyQuotationMasterSyncIfLinked } from "@/lib/services/commercial/linked-commercial-gate";
import type { MasterCommercialValues } from "@/lib/services/commercial/types";
import type { CommercialInputMode, Database, QuotationStatus } from "@/types/database";

import type { QuotationDeliverable } from "@/lib/domains/commercial/quotation-types";

import { approvedQuotationMutationError } from "@/lib/commercial-sync/rules";

import { rejectIfApprovedQuotation } from "./approved-quotation-guard";
import {
  fetchQuotationItemEgpTotals,
  syncCollapsePackageOptionNumbers,
  updateQuotationHeaderRecord,
} from "./repositories/quotation-repository";
import { rollupDeliverableCommercials } from "@/lib/quotations/quotation-deliverable-rollup";
import {
  resolveQuotationDeliverablesWrite,
  shouldPreferDeliverableRollup,
} from "@/lib/quotations/quotation-line-commercial-ssot";

export async function recomputeQuotationTotals(
  supabase: SupabaseClient<Database>,
  quotationId: string
) {
  const { data } = await fetchQuotationItemEgpTotals(supabase, quotationId);

  const totals = computeQuotationTotals(
    (data ?? []).map((r) => ({
      cost_egp: Number((r as { cost_egp: number }).cost_egp ?? 0),
      revenue_egp: Number((r as { revenue_egp: number }).revenue_egp ?? 0),
      gp_value_egp: Number((r as { gp_value_egp: number }).gp_value_egp ?? 0),
      af_value_egp: Number((r as { af_value_egp: number }).af_value_egp ?? 0),
    }))
  );

  await updateQuotationHeaderRecord(supabase, quotationId, {
    total_cost_egp: totals.totalCostEgp,
    total_revenue_egp: totals.totalRevenueEgp,
    total_gp_value_egp: totals.totalGpValueEgp,
    total_gp_pct: totals.totalGpPct,
    total_af_egp: totals.totalAfValueEgp,
    total_agency_margin_egp: totals.totalAgencyMarginEgp,
  });

  return totals;
}

export async function updateQuotationItemCommercials(
  supabase: SupabaseClient<Database>,
  userId: string,
  input: {
    item_id: string;
    quotation_id: string;
    mode: CommercialInputMode;
    cost: number | null;
    cost_currency: string;
    cost_fx_override?: string | null;
    revenue_fx_override?: string | null;
    gp_pct?: number | null;
    revenue?: number | null;
    gp_value?: number | null;
    af_pct?: number | null;
    deliverables?: QuotationDeliverable[];
    sort_order?: number;
  option_number?: number | null;
  option_label?: string | null;
    service_description?: string | null;
    platform?: string | null;
    handle?: string | null;
    followers?: number | null;
    engagement_rate?: number | null;
  },
  options?: {
    skipTotalsRecompute?: boolean;
    confirmCommercialSync?: boolean;
    idempotencyKey?: string;
    expectedConcurrencyToken?: string;
    /** Internal, explicitly confirmed reference-price copy; never used by ordinary edits. */
    rateCardApplication?: {
      sources: Record<string, import("@/features/rate-cards/model").RateSource>;
      expectedDeliverables: QuotationDeliverable[];
      expectedCost: number | null;
      expectedRevenue: number;
      expectedCurrency: string;
    };
  }
) {
  // Independent reads share one network wait; all guards still run before writes.
  const [{ data: quotationMeta }, { data: savedItem, error: savedError }] = await Promise.all([supabase
    .from("quotations")
    .select("status, issue_date")
    .eq("id", input.quotation_id)
    .maybeSingle(),
    supabase.from("quotation_items")
      .select("cost_currency,cost_fx_override,revenue_fx_override")
      .eq("id", input.item_id).eq("quotation_id", input.quotation_id).maybeSingle(),
  ]);
  if (!quotationMeta) return { ok: false as const, message: "Quotation not found." };
  const locked = approvedQuotationMutationError(
    (quotationMeta as { status: QuotationStatus }).status
  );
  if (locked) return locked;
  const issueDate =
    (quotationMeta as { issue_date?: string | null } | null)?.issue_date ?? null;
  if (savedError || !savedItem) return { ok: false as const, message: savedError?.message ?? "Quotation line not found." };
  const saved = savedItem as unknown as { cost_currency: string; cost_fx_override: string | null; revenue_fx_override: string | null };
  const currency = input.cost_currency.toUpperCase();
  const costOverride = input.cost_fx_override !== undefined ? input.cost_fx_override : saved.cost_currency === currency ? saved.cost_fx_override : null;
  const revenueOverride = input.revenue_fx_override !== undefined ? input.revenue_fx_override : saved.cost_currency === currency ? saved.revenue_fx_override : null;
  for (const value of [costOverride, revenueOverride]) {
    if (value != null && (!readCreatorFx(value) || readCreatorFx(value)?.from !== currency))
      return { ok: false as const, message: "The custom exchange rate is invalid or belongs to a different original currency." };
  }
  const rate = await resolveRateToEgp(supabase, currency, issueDate);
  const rolled = input.deliverables?.length
    ? rollupDeliverableCommercials(input.deliverables, {
        lineCurrency: input.cost_currency,
        fxRateToEgp: rate,
      })
    : null;
  const useRolled = !options?.rateCardApplication && shouldPreferDeliverableRollup({
    rolled,
    masterRevenue: input.revenue,
  });

  const line = normalizeCommercialLine({
    mode: useRolled ? rolled!.mode : input.mode,
    cost: useRolled ? rolled!.cost : input.cost,
    costCurrency: input.cost_currency,
    gpPct: useRolled ? rolled!.gpPctInput : input.gp_pct,
    revenue: useRolled ? rolled!.revenue : input.revenue,
    gpValue: useRolled ? rolled!.gpValueInput : input.gp_value,
    afPct: input.af_pct,
    fxRateToEgp: rate,
  }, { preserveRevenuePrecision: true });

  const masterChanges: MasterCommercialValues = {
    cost_fx_override: costOverride,
    revenue_fx_override: revenueOverride,
    creator_cost: line.cost,
    client_revenue: line.revenue,
    cost_currency: line.cost_currency,
    exchange_rate: line.fx_rate_to_egp,
    agency_fee_percent: line.af_pct,
    commercial_input_mode: line.commercial_input_mode,
    gp_pct_input: line.gp_pct,
    gp_value_input: line.gp_value,
  };

  const gate = await applyQuotationMasterSyncIfLinked(supabase, {
    actorId: userId,
    quotationItemId: input.item_id,
    changes: masterChanges,
    options: {
      confirmCommercialSync: options?.confirmCommercialSync,
      idempotencyKey: options?.idempotencyKey,
      expectedConcurrencyToken: options?.expectedConcurrencyToken,
      rateCardSnapshot: options?.rateCardApplication && input.deliverables ? {...options.rateCardApplication,quotationItemId:input.item_id,deliverables:input.deliverables} : undefined,
    },
  });

  if (!gate.ok) {
    return {
      ok: false as const,
      message: gate.message,
      code: gate.code,
      commercialSync: gate.commercialSync,
      financeLock: gate.financeLock,
    };
  }

  const patch: Record<string, unknown> = gate.synced
    ? {}
    : {
        commercial_input_mode: line.commercial_input_mode,
        cost: line.cost,
        cost_currency: line.cost_currency,
        revenue: line.revenue,
        gp_pct: line.gp_pct,
        gp_value: line.gp_value,
        af_pct: line.af_pct,
        af_value: line.af_value,
        fx_rate_to_egp: line.fx_rate_to_egp,
        cost_egp: line.cost_egp,
        revenue_egp: line.revenue_egp,
        gp_value_egp: line.gp_value_egp,
        af_value_egp: line.af_value_egp,
      };

  patch.cost_fx_override = costOverride;
  patch.revenue_fx_override = revenueOverride;
  const conversion = { from: currency, to: "EGP", sourceRateToEgp: rate, targetRateToEgp: 1 };
  patch.cost_egp = creatorFxAmount(line.cost, { ...conversion, override: costOverride });
  patch.revenue_egp = creatorFxAmount(line.revenue, { ...conversion, override: revenueOverride });
  patch.gp_value_egp = Math.round((Number(patch.revenue_egp) - Number(patch.cost_egp)) * 100) / 100;
  patch.af_value_egp = creatorFxAmount(line.af_value, { ...conversion, override: revenueOverride });

  // Cost Detail path: persist deliverables + rolled Master in one UPDATE.
  // Line-Master path (Commercial Workspace / bulk): strip deliverable commercial
  // amounts in the same UPDATE so remount cannot rebuild from stale Cost Detail.
  if (input.deliverables !== undefined) {
    patch.deliverables = resolveQuotationDeliverablesWrite({
      incoming: input.deliverables,
    });
  } else {
    const { data: existingRow, error: existingError } = await supabase
      .from("quotation_items")
      .select("deliverables")
      .eq("id", input.item_id)
      .maybeSingle();
    if (existingError) return { ok: false as const, message: existingError.message };
    const cleared = resolveQuotationDeliverablesWrite({
      existing: (existingRow?.deliverables as unknown as QuotationDeliverable[] | null) ?? [],
    });
    if (cleared) patch.deliverables = cleared;
  }

  if (input.option_label !== undefined) {
    if (input.option_label !== null && input.option_label !== "Additional Service" && input.option_label !== "Deliverables") {
      return { ok: false as const, message: "Invalid option label." };
    }
    patch.option_label = input.option_label;
  }
  if (input.sort_order !== undefined) {
    if (!Number.isSafeInteger(input.sort_order) || input.sort_order < 0) return { ok: false as const, message: "Invalid service order." };
    patch.sort_order = input.sort_order;
  }
  if (input.option_number !== undefined) {
    patch.option_number =
      input.option_number == null
        ? null
        : Math.max(1, Math.floor(input.option_number));
  }
  if (input.service_description !== undefined) {
    patch.service_description = input.service_description?.trim() || null;
  }
  if (input.platform !== undefined) patch.platform = input.platform;
  if (input.handle !== undefined) patch.handle = input.handle;
  if (input.followers !== undefined) patch.followers = input.followers;
  if (input.engagement_rate !== undefined) patch.engagement_rate = input.engagement_rate;

  if (Object.keys(patch).length > 0 && !(gate.synced && gate.rateCardSnapshotApplied)) {
    if (options?.rateCardApplication) patch.rate_card_sources = options.rateCardApplication.sources;
    let write = supabase
      .from("quotation_items")
      .update(patch as never)
      .eq("id", input.item_id).eq("quotation_id", input.quotation_id);
    if (options?.rateCardApplication) {
      write = write.eq("deliverables", JSON.stringify(options.rateCardApplication.expectedDeliverables));
      write = write.eq("revenue", options.rateCardApplication.expectedRevenue).eq("cost_currency", options.rateCardApplication.expectedCurrency);
      write = options.rateCardApplication.expectedCost == null ? write.is("cost", null) : write.eq("cost", options.rateCardApplication.expectedCost);
    }
    const { error, data: written } = await write.select("id");
    if (error) return { ok: false as const, message: error.message };
    if (options?.rateCardApplication && !written?.length) return { ok: false as const, message: "Quotation changed. Preview again before applying rates." };
  }

  // Sync service already recalculates when linked; still recompute unless deferred.
  const totals = options?.skipTotalsRecompute
    ? null
    : await recomputeQuotationTotals(supabase, input.quotation_id);

  await syncQuotationChangeToShortlist(supabase, {
    quotationId: input.quotation_id,
    actorId: userId,
    quotationItemId: input.item_id,
    event:
      input.deliverables ||
      input.service_description !== undefined ||
      input.platform !== undefined
        ? "deliverables"
        : "commercial",
  });

  return {
    ok: true as const,
    totals,
    fx_rate_to_egp: line.fx_rate_to_egp,
    commercialSynced: gate.synced,
  };
}

export async function removeQuotationItemWithSync(
  supabase: SupabaseClient<Database>,
  userId: string,
  input: { item_id: string; quotation_id: string }
) {
  const locked = await rejectIfApprovedQuotation(supabase, input.quotation_id);
  if (locked) return locked;

  await syncQuotationChangeToShortlist(supabase, {
    quotationId: input.quotation_id,
    actorId: userId,
    quotationItemId: input.item_id,
    event: "remove",
  });

  const { error } = await supabase
    .from("quotation_items")
    .delete()
    .eq("id", input.item_id);
  if (error) return { ok: false as const, message: error.message };

  await syncCollapsePackageOptionNumbers(supabase, input.quotation_id);
  await recomputeQuotationTotals(supabase, input.quotation_id);
  const { data: quotation } = await supabase
    .from("quotations")
    .select("shortlist_id")
    .eq("id", input.quotation_id)
    .maybeSingle();
  const { syncOpenClientWorkspaceRosterBestEffort } = await import(
    "@/features/client-workspace/sync-open-roster"
  );
  await syncOpenClientWorkspaceRosterBestEffort(supabase, {
    userId,
    quotationId: input.quotation_id,
    shortlistId: (quotation as { shortlist_id?: string | null } | null)?.shortlist_id,
  });
  return { ok: true as const };
}

async function ensureCreatorOnLinkedShortlist(
  supabase: SupabaseClient<Database>,
  shortlistId: string,
  item: Record<string, unknown>,
  userId: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  const unifiedId = (item.unified_id as string | null) ?? null;
  const influencerId = (item.influencer_id as string | null) ?? null;
  const profileId = (item.profile_id as string | null) ?? null;

  if (!unifiedId && !influencerId && !profileId) {
    return { ok: false, message: "This line has no linked creator profile." };
  }

  let existingQuery = supabase
    .from("discovery_shortlist_items")
    .select("id")
    .eq("shortlist_id", shortlistId);

  if (unifiedId) existingQuery = existingQuery.eq("unified_id", unifiedId);
  else if (influencerId) existingQuery = existingQuery.eq("influencer_id", influencerId);
  else if (profileId) existingQuery = existingQuery.eq("profile_id", profileId);

  const { data: existing } = await existingQuery.maybeSingle();
  if (existing?.id) return { ok: true };

  const { data: maxRow } = await supabase
    .from("discovery_shortlist_items")
    .select("sort_order")
    .eq("shortlist_id", shortlistId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const sortOrder = Number((maxRow as { sort_order?: number } | null)?.sort_order ?? -1) + 1;

  const { error } = await supabase.from("discovery_shortlist_items").insert({
    shortlist_id: shortlistId,
    influencer_id: influencerId,
    profile_id: profileId,
    unified_id: unifiedId,
    added_by: userId,
    commercial_input_mode: item.commercial_input_mode,
    cost: item.cost,
    cost_currency: item.cost_currency,
    revenue: item.revenue,
    gp_pct: item.gp_pct,
    gp_value: item.gp_value,
    cost_egp: item.cost_egp,
    revenue_egp: item.revenue_egp,
    gp_value_egp: item.gp_value_egp,
    deliverables: item.deliverables,
    service_description: item.service_description,
    option_number: item.option_number,
    sort_order: sortOrder,
  } as never);

  if (error) return { ok: false, message: error.message };
  return { ok: true };
}

export async function returnQuotationItemToShortlist(
  supabase: SupabaseClient<Database>,
  userId: string,
  input: { item_id: string; quotation_id: string }
) {
  const { data: quotation, error: quotationError } = await supabase
    .from("quotations")
    .select("status, shortlist_id")
    .eq("id", input.quotation_id)
    .maybeSingle();

  if (quotationError) return { ok: false as const, message: quotationError.message };
  if (!quotation) return { ok: false as const, message: "Quotation not found." };
  const locked = approvedQuotationMutationError(
    (quotation as { status: QuotationStatus }).status
  );
  if (locked) return locked;
  const shortlistId = (quotation as { shortlist_id: string | null } | null)?.shortlist_id;
  if (!shortlistId) {
    return { ok: false as const, message: "This quotation is not linked to a shortlist." };
  }

  const { data: item, error: itemError } = await supabase
    .from("quotation_items")
    .select("*")
    .eq("id", input.item_id)
    .eq("quotation_id", input.quotation_id)
    .maybeSingle();

  if (itemError) return { ok: false as const, message: itemError.message };
  if (!item) return { ok: false as const, message: "Quotation line not found." };

  const ensured = await ensureCreatorOnLinkedShortlist(
    supabase,
    shortlistId,
    item as Record<string, unknown>,
    userId
  );
  if (!ensured.ok) return ensured;

  const { error: deleteError } = await supabase
    .from("quotation_items")
    .delete()
    .eq("id", input.item_id);
  if (deleteError) return { ok: false as const, message: deleteError.message };

  await recomputeQuotationTotals(supabase, input.quotation_id);
  return { ok: true as const, message: "Creator returned to shortlist." };
}
