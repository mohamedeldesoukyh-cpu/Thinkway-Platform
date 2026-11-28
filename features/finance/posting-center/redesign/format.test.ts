import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allocationLines, checkAmount, money, sumAmounts, totalsByCurrency } from './format';
import type { Row } from './types';
test('currency subtotals retain cents at the API maximum magnitude', () => {
  const rows = [
    { currency: 'EGP', net: '9999999999999999.99', tax: '0', total: '9999999999999999.99' },
    { currency: 'EGP', net: '0.01', tax: '0', total: '0.01' },
    { currency: 'USD', net: '1.00', tax: '0', total: '1.00' },
  ] as Row[];
  assert.deepEqual(totalsByCurrency(rows).map(x => [x.currency, x.total]),
    [['EGP', '10000000000000000.00'], ['USD', '1.00']]);
  assert.equal(money('9999999999999999.99'), '9,999,999,999,999,999.99');
  assert.equal(sumAmounts({ a: '0.1', b: '0.2' }), '0.30');
});
test('allocation inputs follow route syntax and preserve explicit clearing', () => {
  assert.equal(checkAmount('9999999999999999.99'), null);
  assert.equal(checkAmount('10000000000000000'), 'too_large');
  assert.equal(checkAmount('1.234'), 'too_many_decimals');
  assert.equal(checkAmount('-1'), 'negative');
  assert.equal(checkAmount('.'), 'not_a_number');
  assert.deepEqual(allocationLines({ a: '', b: '0.00' }), []);
  assert.deepEqual(allocationLines({ a: ' 1.20 ' }), [{ id: 'a', amount: '1.20' }]);
});
