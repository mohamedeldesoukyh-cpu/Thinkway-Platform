import { NextResponse } from 'next/server';
import { z } from 'zod';
import { accountingContext } from '@/features/accounting/setup-server';
import { isoDate } from '@/features/accounting/journal-validation';
import { assertCsrfRequest } from '@/lib/security/csrf';

const uuid = z.string().uuid();
const amount = z.string().regex(/^\d+(\.\d{1,2})?$/);
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
export async function GET(request: Request) {
  try {
    const { db } = await accountingContext();
    const company = uuid.parse(new URL(request.url).searchParams.get('company'));
    const result = await db.rpc('tw_accounting_prebilling_queue', { p_company: company });
    if (result.error) throw Error(result.error.message);
    return reply(result.data);
  } catch (error) { return reply({ error: error instanceof Error ? error.message : 'Could not load prebilling' }, 400); }
}
export async function POST(request: Request) {
  const csrf = assertCsrfRequest(request);
  if (!csrf.ok) return reply({ error: csrf.reason }, 403);
  try {
    const { db, access } = await accountingContext();
    if (!access.manage) return reply({ error: 'Accounting management required' }, 403);
    const body = z.object({ company: uuid, id: uuid, amount, date: isoDate, request: uuid, total: amount, recognized: amount, achieved: amount }).parse(await request.json());
    const result = await db.rpc('tw_accounting_recognize_prebilling', {
      p_company: body.company, p_id: body.id, p_amount: body.amount, p_date: body.date, p_request: body.request,
      p_expected_total: body.total, p_expected_recognized: body.recognized, p_expected_achieved: body.achieved,
    });
    if (result.error) return reply({ error: result.error.message }, result.error.code === '40001' ? 409 : 400);
    return reply({ journal: result.data });
  } catch (error) { return reply({ error: error instanceof Error ? error.message : 'Could not post achievement' }, 400); }
}
