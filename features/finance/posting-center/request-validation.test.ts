import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMediaPostingRequest } from './request-validation';

const doc = { company: 'ffb50378-b70e-4d15-b837-b183ead87ba6', id: '60822f89-4adf-457d-aa77-a02e9f286aee', type: 'client_invoice' };
test('first-time posting accepts queue version zero; reposting accepts a persisted version', () => {
  for (const version of [undefined, 0, 2]) {
    assert.equal(parseMediaPostingRequest({ ...doc, operation: 'post', token: 'source-token', version }).operation, 'post');
  }
});
test('posting still requires a source token', () => {
  for (const token of [undefined, '', 'x'.repeat(65)]) {
    assert.throws(() => parseMediaPostingRequest({ ...doc, operation: 'post', version: 0, token }), /Browse again/);
  }
});
test('unpost and allocate reject absent or nonpositive versions', () => {
  for (const operation of ['unpost', 'allocate']) {
    for (const version of [undefined, 0, -1, 1.5]) {
      assert.throws(() => parseMediaPostingRequest({ ...doc, operation, version, reason: 'Correction', lines: [] }), /Browse again/);
    }
    assert.equal(parseMediaPostingRequest({ ...doc, operation, version: 2, reason: 'Correction', lines: [] }).operation, operation);
  }
});
test('unposting requires a meaningful reason and allocation retains amount validation', () => {
  assert.throws(() => parseMediaPostingRequest({ ...doc, operation: 'unpost', version: 2, reason: '  ' }));
  assert.throws(() => parseMediaPostingRequest({ ...doc, operation: 'allocate', version: 2, lines: [{ id: doc.id, amount: '-1' }] }));
});
