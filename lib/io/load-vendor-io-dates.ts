import type { VendorIoRow } from '@/lib/domains/io/types';
import { vendorIoPublishingDates } from './vendor-io-dates';
type Client = Awaited<ReturnType<typeof import('@/lib/supabase/server').createSupabaseServerClient>>;
type Line = { id: string; assignment_deliverables: Parameters<typeof vendorIoPublishingDates>[0] };
type Link = { vendor_io_id: string; campaign_line_id: string; line: Line | Line[] | null };
type Invoice = { assignment_line_id: string; vendor_id: string; supplier_date: string | null };

/** Batch reads under the caller's normal RLS; no privileged access or per-row requests. */
export async function loadVendorIoDates(client: Client, rows: VendorIoRow[]) {
  const result = new Map<string, Pick<VendorIoRow, 'publishing_dates' | 'supplier_invoice_dates'>>();
  if (!rows.length) return result;
  const { data, error } = await client.from('vendor_io_lines').select('vendor_io_id,campaign_line_id,line:campaign_line_id(id,assignment_deliverables(platform,deliverable_type,live_date,metadata))').in('vendor_io_id', rows.map(row => row.id));
  if (error) return result;
  const links = (data ?? []) as unknown as Link[];
  const lineIds = [...new Set(links.map(link => link.campaign_line_id))];
  const invoices = lineIds.length ? await client.from('tw_accounting_cost_invoices' as never).select('assignment_line_id,vendor_id,supplier_date').in('assignment_line_id', lineIds).eq('status', 'supplier') : { data: [], error: null };
  for (const row of rows) {
    const scope = links.filter(link => link.vendor_io_id === row.id);
    const scopeIds = new Set(scope.map(link => link.campaign_line_id));
    const deliverables = scope.flatMap(link => (Array.isArray(link.line) ? link.line[0] : link.line)?.assignment_deliverables ?? []);
    const dates = invoices.error ? [] : ((invoices.data ?? []) as unknown as Invoice[]).filter(invoice => scopeIds.has(invoice.assignment_line_id) && invoice.vendor_id === row.influencer_id).map(invoice => invoice.supplier_date).filter((date): date is string => Boolean(date));
    result.set(row.id, { publishing_dates: vendorIoPublishingDates(deliverables), supplier_invoice_dates: [...new Set(dates)] });
  }
  return result;
}
