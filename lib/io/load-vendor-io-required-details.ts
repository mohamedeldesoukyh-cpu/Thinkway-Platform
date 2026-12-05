import { missingVendorIoRequiredDetails, optionalVendorIoDetails, type IoCreatorDetails } from './vendor-io-required-details';
import { boostingFromDeliverables, type BoostingDeliverable } from './vendor-io-scope-terms';
type Client = Awaited<ReturnType<typeof import('@/lib/supabase/server').createSupabaseServerClient>>;
const one = <T>(value: T | T[] | null): T | null => Array.isArray(value) ? value[0] ?? null : value;

/** Fresh database checks shared by register, detail drawer and email server action. */
export async function loadVendorIoReadinessDetails(client: Client, ids: string[]): Promise<Map<string, { missing: string[]; optionalMissing: string[]; boostingTerms: string | null; automaticBoosting: string }>> {
  if (!ids.length) return new Map();
  const [ios, lines] = await Promise.all([
    client.from('vendor_ios').select('id,special_payment_terms,boosting_terms,influencers:influencer_id(legal_name,email,phone,payment_terms,payment_details,metadata,city,country_code,management_agency)').in('id', ids),
    client.from('vendor_io_lines').select('vendor_io_id,line:campaign_line_id(assignment_deliverables(deliverable_type,quantity,platform,metadata))').in('vendor_io_id', ids),
  ]);
  const result = new Map(ids.map(id => [id, { missing: ['Required IO details could not be verified. Refresh and retry.'], optionalMissing: [] as string[], boostingTerms: null as string | null, automaticBoosting: "No boosting" }]));
  if (ios.error || lines.error) return result;
  type Line = { vendor_io_id: string; line: { assignment_deliverables: BoostingDeliverable[] } | { assignment_deliverables: BoostingDeliverable[] }[] | null };
  for (const io of (ios.data ?? []) as unknown as { id: string; special_payment_terms: string | null; boosting_terms?: string | null; influencers: IoCreatorDetails | IoCreatorDetails[] | null }[]) {
    const deliverables = ((lines.data ?? []) as unknown as Line[]).filter(line => line.vendor_io_id === io.id).flatMap(line => one(line.line)?.assignment_deliverables ?? []);
    const creator = one(io.influencers);
    const missing = missingVendorIoRequiredDetails(creator, io.special_payment_terms, deliverables);
    result.set(io.id, { boostingTerms: io.boosting_terms ?? null, automaticBoosting: boostingFromDeliverables(deliverables), missing, optionalMissing: optionalVendorIoDetails(creator) });
  }
  return result;
}

export async function loadVendorIoRequiredDetails(client: Client, ids: string[]) {
  const result = await loadVendorIoReadinessDetails(client, ids);
  return new Map([...result].map(([id, detail]) => [id, detail.missing]));
}
