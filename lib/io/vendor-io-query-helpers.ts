import { loadVendorIoReadinessDetails } from "./load-vendor-io-required-details";
import { loadVendorIoDates } from './load-vendor-io-dates';
import type { VendorIoRow } from "@/lib/domains/io/types";

type SupabaseClient = Awaited<ReturnType<typeof import("@/lib/supabase/server").createSupabaseServerClient>>;

export async function loadVendorIoReopenEligibility(supabase: SupabaseClient, ids: string[]) {
  if (!ids.length) return new Map<string,{eligible:boolean;reason:string|null}>();
  const {data,error} = await supabase.rpc("vendor_io_reopen_eligibility" as never, {p_ios:[...new Set(ids)]} as never);
  if(error) return new Map(ids.map(id=>[id,{eligible:false,reason:"Unable to verify payment and invoice status. Refresh and try again."}]));
  return new Map(((data ?? []) as {io_id:string;eligible:boolean;reason:string|null}[]).map(check=>[check.io_id,check]));
}

export async function attachVendorIoUngenerateEligibility(supabase: SupabaseClient, rows: VendorIoRow[]): Promise<VendorIoRow[]> {
  if (!rows.length) return rows;
  const [checks, undo, required, dates] = await Promise.all([
    loadVendorIoReopenEligibility(supabase,rows.map(row=>row.id)),
    supabase.rpc('vendor_io_manual_acceptance_eligibility' as never, { p_ios: rows.filter(row => row.status === 'approved').map(row => row.id) } as never),
    loadVendorIoReadinessDetails(supabase, rows.map(row => row.id)),
    loadVendorIoDates(supabase, rows),
  ]);
  const undoIds = new Set(undo.error ? [] : ((undo.data ?? []) as { io_id: string; eligible: boolean }[]).filter(check => check.eligible).map(check => check.io_id));
  return rows.map(row=>({ ...row,
    ...dates.get(row.id),
    required_details_missing: required.get(row.id)?.missing,
    boosting_terms: required.get(row.id)?.boostingTerms,
    automatic_boosting_terms: required.get(row.id)?.automaticBoosting,
    optional_details_missing: required.get(row.id)?.optionalMissing,
    manual_acceptance_undo_eligible: undoIds.has(row.id),
    ungenerate_eligible: checks.get(row.id)?.eligible === true,
    ungenerate_ineligible_reason: checks.get(row.id)?.reason ?? null,
  }));
}
