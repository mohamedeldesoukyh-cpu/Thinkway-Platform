import test from 'node:test';
import assert from 'node:assert/strict';
import { vendorIoPublishingDates, vendorIoPaymentDate, formatIoDate } from './vendor-io-dates';
import { loadVendorIoDates } from './load-vendor-io-dates';
import type { VendorIoRow } from '@/lib/domains/io/types';

test('actual replaces scheduled per deliverable, while mixed dates keep their real basis', () => {
  const dates = vendorIoPublishingDates([
    { platform: 'Instagram', live_date: '2026-12-02', metadata: { planned_posting_date: '2026-12-01' } },
    { platform: 'TikTok', metadata: { planned_posting_date: '2026-12-10' } },
    { live_date: '2026-02-30', metadata: { planned_posting_date: '2026-02-31' } },
    {},
  ]);
  assert.deepEqual(dates.map(({ date, kind }) => ({ date, kind })), [{ date: '2026-12-02', kind: 'actual' }, { date: '2026-12-10', kind: 'scheduled' }]);
  assert.equal(formatIoDate('2026-12-02'), '2 Dec 26');
  assert.deepEqual(vendorIoPublishingDates([{}]), []);
});
test('invoice terms never use publication or internal cost dates as a substitute', () => {
  const row = { vendor_payment_terms: 'net_30', special_payment_terms: null, publishing_dates: [{ date: '2026-12-02', kind: 'actual' as const, label: 'Reel' }] };
  assert.equal(vendorIoPaymentDate(row).date, null);
  assert.equal(vendorIoPaymentDate({ ...row, supplier_invoice_dates: ['2026-12-03'] }).date, '2027-01-02');
  assert.equal(vendorIoPaymentDate({ ...row, supplier_invoice_dates: ['2026-12-03', '2026-12-05'] }).date, null);
});
test('date-only arithmetic handles month/year/leap changes and unsaved term previews', () => {
  const row = { vendor_payment_terms: null, special_payment_terms: 'Net 30 Days from Invoice', publishing_dates: [{ date: '2028-02-20', kind: 'scheduled' as const, label: 'Reel' }] };
  const preview = vendorIoPaymentDate(row, 'Net 15 Days from Publication');
  assert.equal(preview.date, '2028-03-06');
  assert.equal(preview.kind, 'scheduled');
  assert.match(preview.reason, /scheduled publishing/);
  assert.equal(vendorIoPaymentDate(row).date, null);
  assert.equal(vendorIoPaymentDate(row, '').date, null);
});
test('no dates, multiple dates and ambiguous milestone/custom terms never invent a deadline', () => {
  const row = { vendor_payment_terms: null, special_payment_terms: null };
  for (const terms of ['Net 30 Days from Publication', '100% advance payment', '50% advance, 50% on completion', 'Due on receipt', 'As discussed']) assert.equal(vendorIoPaymentDate(row, terms).date, null);
  assert.equal(vendorIoPaymentDate({ ...row, publishing_dates: [{ date: '2026-12-01', kind: 'actual', label: 'Reel' }, { date: '2026-12-03', kind: 'scheduled', label: 'Video' }] }, 'Net 30 Days from Publication').date, null);
});
test('batch lookup scopes supplier invoice dates to the same creator and linked line', async () => {
  const calls: string[] = [];
  const client = { from(table: string) {
    calls.push(table);
    return { select() { return this; }, in() {
      if (table === 'vendor_io_lines') return Promise.resolve({ data: [{ vendor_io_id: 'io', campaign_line_id: 'line', line: [{ id: 'line', assignment_deliverables: [{ live_date: '2026-12-01' }] }] }] });
      return { eq(_field: string, status: string) { assert.equal(status, 'supplier'); return Promise.resolve({ data: [{ assignment_line_id: 'line', vendor_id: 'creator', supplier_date: '2026-12-02' }, { assignment_line_id: 'line', vendor_id: 'replaced-creator', supplier_date: '2026-11-02' }, { assignment_line_id: 'other', vendor_id: 'creator', supplier_date: '2026-10-02' }] }); } };
    } };
  } };
  const result = await loadVendorIoDates(client as never, [{ id: 'io', influencer_id: 'creator' } as VendorIoRow]);
  assert.deepEqual(result.get('io')?.supplier_invoice_dates, ['2026-12-02']);
  assert.equal(result.get('io')?.publishing_dates?.[0].date, '2026-12-01');
  assert.equal(calls.length, 2);
});
