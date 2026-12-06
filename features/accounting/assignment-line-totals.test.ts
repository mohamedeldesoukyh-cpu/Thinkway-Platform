import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consolidateAssignmentLines } from './assignment-line-totals';
test('consolidates deliverables but preserves account, party, currency and assignment boundaries', () => {
  const line = { account: '411001', clientId: 'client', lineCurrency: 'EGP', lineRate: '1', debit: '0', credit: '100.01', foreignDebit: '0', foreignCredit: '100.01', description: 'TW-2026-0007-E — Creator · Option 1 · Instagram instagram_reel #1' };
  const tt = { ...line, credit: '99.99', foreignCredit: '99.99', description: 'TW-2026-0007-E — Creator · Option 1 · TikTok mirrored_tt #1' };
  const result = consolidateAssignmentLines([line, tt, { ...line, account: '221001' }, { ...line, clientId: 'other' }, { ...line, lineCurrency: 'USD' }]);
  assert.equal(result.length, 4);
  assert.equal(result[0].credit, '200.00');
  assert.equal(result[0].foreignCredit, '200.00');
  assert.equal(result[0].description, 'Camp#26-7-E — Creator / IG, TT');
  assert.equal(consolidateAssignmentLines([line, tt], false).length, 2);
});
