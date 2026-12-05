import test from 'node:test';
import assert from 'node:assert/strict';
import { missingVendorIoRequiredDetails, optionalVendorIoDetails } from './vendor-io-required-details';
import { loadVendorIoRequiredDetails } from './load-vendor-io-required-details';
import { vendorIoLegalName } from './vendor-io-legal-name';
const creator = { legal_name: 'Test Creator', email: 'test@example.invalid', phone: '+201000000000', payment_terms: 'net_30', metadata: { national_id: 'test-id', address: 'Test address' } };
const deliverables = [{ deliverable_type: 'instagram_reel', quantity: 1 }];
test('missing both profile and bank legal name blocks sending', () => {
  assert.deepEqual(missingVendorIoRequiredDetails({ email: 'test@example.invalid' }, null, deliverables), ['Creator legal name', 'Agreed payment terms']);
});

test('saved bank beneficiary supplies IO legal name without overwriting an explicit profile legal name', () => {
  const bankProfile = {email:'test@example.invalid',payment_details:{beneficiary_name:'Sahar Ashour'}};
  assert.equal(vendorIoLegalName(bankProfile),'Sahar Ashour');
  assert.deepEqual(missingVendorIoRequiredDetails(bankProfile,null,deliverables),['Agreed payment terms']);
  assert.deepEqual(missingVendorIoRequiredDetails(bankProfile,'Net 30',deliverables),[]);
  assert.equal(vendorIoLegalName({...bankProfile,legal_name:'Sahar Legal Name'}),'Sahar Legal Name');
  assert.equal(vendorIoLegalName({payment_details:{beneficiary_name:'  '}}),null);
});
test('complete profile and deliverables enable sending; special terms replace missing profile terms', () => {
  assert.deepEqual(missingVendorIoRequiredDetails(creator, null, deliverables), []);
  assert.deepEqual(missingVendorIoRequiredDetails({ ...creator, payment_terms: null }, '50% advance, 50% on completion', deliverables), []);
});
test('bank, optional exclusivity and usage fields do not create unrelated blockers', () => assert.deepEqual(missingVendorIoRequiredDetails(creator, null, deliverables), []));
test('managed creators require the contracting agency details', () => {
  assert.deepEqual(missingVendorIoRequiredDetails({ metadata: { has_management_agency: true }, payment_terms: 'net_30' }, null, deliverables), ['Recipient email', 'Agency legal name', 'Agency representative']);
});
test('missing or invalid deliverable quantities block sending', () => {
  assert.ok(missingVendorIoRequiredDetails(creator, null, []).includes('Deliverables and quantities'));
  assert.ok(missingVendorIoRequiredDetails(creator, null, [{ ...deliverables[0], quantity: 0 }]).includes('Deliverables and quantities'));
});
test('database readiness lookup fails closed and resolves relation arrays', async () => {
  const client = (failure: boolean) => ({ from(table: string) { return { select() { return this; }, async in() { return failure ? { error: {} } : { data: table === 'vendor_ios' ? [{ id: 'io', influencers: [creator], special_payment_terms: null }] : [{ vendor_io_id: 'io', line: [{ assignment_deliverables: deliverables }] }] }; } }; } });
  assert.deepEqual((await loadVendorIoRequiredDetails(client(false) as never, ['io'])).get('io'), []);
  assert.match((await loadVendorIoRequiredDetails(client(true) as never, ['io'])).get('io')![0], /could not be verified/);
});

test('ID, phone and address are optional warnings sourced from the creator profile', () => {
 const profile = { legal_name: 'Test', email: 'test@example.invalid', payment_terms: 'net_30' };
 assert.deepEqual(missingVendorIoRequiredDetails(profile, null, deliverables), []);
 assert.deepEqual(optionalVendorIoDetails(profile), ['National ID / trade licence', 'Creator phone', 'Creator address']);
 assert.deepEqual(optionalVendorIoDetails(creator), []);
 assert.ok(optionalVendorIoDetails({...profile,country_code:'EG',city:'Cairo'}).includes('Creator address'));
});
