import { queueCampaignNames } from '@/features/finance/posting-center/queue-campaigns';
import { loadMediaQueuePage } from '@/features/finance/posting-center/queue-page';
import type { Row } from '@/features/finance/posting-center/redesign/types';
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { accountingContext } from '@/features/accounting/setup-server';
import { assertCsrfRequest } from '@/lib/security/csrf';
import { requireFinancePermission } from '@/lib/auth/permissions-server';
import { isoDate } from '@/features/accounting/journal-validation';
import { mediaDocumentType as type, parseMediaPostingRequest } from '@/features/finance/posting-center/request-validation';

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const error = (e: unknown) => reply({ error: e instanceof Error ? e.message : 'Posting request failed' }, 400);
export async function GET(request: Request) {
  try {
    const { db, access } = await accountingContext();
    const permission = await requireFinancePermission(db, 'finance.read');
    if (!access.media || 'error' in permission) return reply({ error: 'Media Finance access required' }, 403);
    const q = new URL(request.url).searchParams;
    const company = z.string().uuid().parse(q.get('company'));
    if (q.get('mode') === 'source') {
      const r = await db.rpc('tw_accounting_media_source', { p_company: company, p_type: type.parse(q.get('type')), p_id: z.string().uuid().parse(q.get('id')) });
      if (r.error) throw Error(r.error.message);
      return reply(r.data);
    }
    if (q.get('mode') === 'allocations') {
      const r = await db.rpc('tw_accounting_note_allocation_read', { p_company: company, p_type: type.parse(q.get('type')), p_id: z.string().uuid().parse(q.get('id')) });
      if (r.error) throw Error(r.error.message);
      return reply(r.data);
    }
    const types = q.get('type') === 'cost' ? ['supplier_invoice','internal_cost'] : [type.parse(q.get('type'))];
    const from = isoDate.parse(q.get('from')), to = isoDate.parse(q.get('to'));
    const page = z.coerce.number().int().min(0).max(2000).parse(q.get('page') ?? 0);
    const result = await loadMediaQueuePage<Row>(types, page, async (sourceType, offset) => {
      const r = await db.rpc('tw_accounting_media_queue', { p_company: company, p_type: sourceType, p_from: from, p_to: to, p_posted: q.get('posted') === 'true', p_offset: offset });
      if (r.error) throw Error(r.error.message);
      return r.data;
    });
    // Validate the shared VAT mapping once per page before offering taxed supplier
    // invoices as ready. The posting transaction remains the final authority.
    if (q.get('posted') !== 'true' && result.rows.some(r => r.type === 'supplier_invoice' && Number(r.tax) > 0)) {
      const mappings = await db.rpc('tw_accounting_mappings_read', { p_company: company });
      if (mappings.error) throw Error('Could not verify VAT posting settings. Refresh to try again.');
      const mapping = (mappings.data as Array<{ key: string; account: string | null; active: boolean }>).find(m => m.key === 'input_vat');
      const account = mapping?.account ? await db.from('tw_accounting_accounts')
        .select('active,kind,account_type,normal_balance,subledger').eq('company_id', company).eq('code', mapping.account).maybeSingle() : null;
      if (account?.error) throw Error('Could not verify VAT account setup. Refresh to try again.');
      const a = account?.data;
      if (!mapping?.active || !a?.active || a.kind !== 'Control' || a.account_type !== 'Asset' || a.normal_balance !== 'Debit' || a.subledger !== 'Supplier / creator') {
        result.rows = result.rows.map(r => r.type === 'supplier_invoice' && Number(r.tax) > 0 && r.eligible
          ? { ...r, eligible: false, reason: `Select an active Asset Control account (${mapping?.account ?? 'Input VAT'}).` } : r);
      }
    }
    return reply({ ...result, rows: await queueCampaignNames(db, result.rows) });
  } catch (e) { return error(e); }
}
export async function POST(request: Request) {
  const csrf = assertCsrfRequest(request);
  if (!csrf.ok) return reply({ error: csrf.reason }, 403);
  try {
    const { db, access } = await accountingContext();
    const permission = await requireFinancePermission(db, 'finance.write');
    if (!access.media || !access.manage || 'error' in permission) return reply({ error: 'Media Finance and Accounting management access required' }, 403);
    const v = parseMediaPostingRequest(await request.json());
    if (v.operation === 'allocate') {
      const r = await db.rpc('tw_accounting_note_allocate', { p_company: v.company, p_type: v.type, p_id: v.id, p_version: v.version, p_lines: v.lines });
      if (r.error) return reply({ error: r.error.message }, r.error.code === '42501' ? 403 : r.error.code === '40001' ? 409 : 400);
      return reply({ saved: true });
    }
    const r = v.operation === 'post'
      ? await db.rpc('tw_accounting_media_post', { p_company: v.company, p_type: v.type, p_id: v.id, p_token: v.token })
      : await db.rpc('media_unpost_document', { p_company: v.company, p_type: v.type, p_id: v.id, p_version: v.version, p_reason: v.reason });
    if (r.error) return reply({ error: r.error.message }, r.error.code === '42501' ? 403 : r.error.code === '40001' ? 409 : 400);
    revalidatePath('/campaigns', 'layout');
    revalidatePath('/billing');
    return reply(v.operation === 'unpost' ? r.data : { journal: r.data });
  } catch (e) { return error(e); }
}
