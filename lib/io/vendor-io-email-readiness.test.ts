import assert from 'node:assert/strict';
import test from 'node:test';
import type { VendorIoRow } from '@/lib/domains/io/types';
import { vendorIoEmailReadiness } from './vendor-io-email-readiness';

const row = { required_details_missing: [], id: 'io', status: 'generated', influencer_id: 'creator', campaign_header_id: 'campaign', influencer_email: 'creator@example.com', amount: 85000, currency_code: 'EGP', document_number: 'VIO-26-61', terms_html: '<p>Agreement</p>', ungenerate_eligible: false } as VendorIoRow;
test('complete posted IO is sendable even when withdrawal is restricted', () => assert.equal(vendorIoEmailReadiness(row).ready, true));
test('saved terms may clear cached files without blocking a previously generated IO', () => {
  assert.equal(vendorIoEmailReadiness({...row,terms_html:null,generated_html_url:null,generated_pdf_url:null,document_generated_at:'2026-12-06T00:00:00Z'}).ready,true);
});
test('missing or invalid email is explained and disables sending', () => {
  for (const email of [null, '', 'invalid']) {
    const result = vendorIoEmailReadiness({ ...row, influencer_email: email });
    assert.equal(result.ready, false); assert.match(result.reason!, /Recipient email/);
  }
});
test('missing document and invalid commercial details are explained', () => {
  const result = vendorIoEmailReadiness({ ...row, terms_html: null, amount: NaN, currency_code: '' });
  assert.equal(result.ready, false); assert.match(result.reason!, /amount and currency/); assert.match(result.reason!, /generated IO document/);
});
test('sent and failed emails may be retried; completed and outdated IOs cannot be sent', () => {
  assert.equal(vendorIoEmailReadiness({ ...row, status: 'sent', delivery_status: 'failed' }).ready, true);
  for (const status of ['approved', 'cancelled', 'revision_required', 'rejected'] as VendorIoRow['status'][]) assert.equal(vendorIoEmailReadiness({ ...row, status }).ready, false);
  assert.equal(vendorIoEmailReadiness({ ...row, is_superseded: true }).ready, false);
});
