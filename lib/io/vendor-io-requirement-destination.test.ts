import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vendorIoRequirementDestination as destination } from './vendor-io-requirement-destination';

test('email completion targets the contracting party rather than the wrong profile email', () => {
  assert.deepEqual(destination('Recipient email'), { tab: 'general', kind: 'profile', field: 'contact', profileTab: 'overview' });
  assert.deepEqual(destination('Recipient email', true), { tab: 'general', kind: 'profile', field: 'agency_contact', profileTab: 'contracts' });
});
test('required terms and assignment issues have direct destinations', () => {
  assert.deepEqual(destination('Agreed payment terms'), { tab: 'terms', kind: 'payment' });
  assert.equal(destination('Deliverables and quantities').kind, 'assignment');
  assert.equal(destination('a valid amount and currency').kind, 'assignment');
  assert.equal(destination('the generated IO document').tab, 'activity');
});
test('all optional notices navigate to an editable profile field; lookup failures retry', () => {
  for (const label of ['National ID / trade licence', 'Creator phone', 'Creator address', 'Agency registration number', 'Agency phone', 'Agency address']) {
    assert.equal(destination(label).kind, 'profile', label);
    assert.equal(destination(label).tab, 'general');
  }
  assert.equal(destination('Creator details could not be verified').kind, 'refresh');
});
