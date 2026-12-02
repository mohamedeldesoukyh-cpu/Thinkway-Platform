import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { groupQuotationVersions, quotationVersionNumber } from '@/lib/quotations/quotation-versions';

/** Query through the caller's RLS session; never expose inaccessible snapshots. */
export async function loadQuotationVersionChain(supabase: SupabaseClient<Database>, quotationId: string) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.from('quotations')
      .select('id,serial_number,parent_quotation_id,version_number,status,created_at')
      .order('id').range(offset, offset + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return (groupQuotationVersions(rows).find(group => group.some(row => row.id === quotationId)) ?? [])
    .map(row => ({ ...row, version_number: quotationVersionNumber(row) }));
}
