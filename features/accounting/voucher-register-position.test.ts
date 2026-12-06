import {test} from 'node:test';
import assert from 'node:assert/strict';
import {voucherPrecedingFilter} from './voucher-register-position';
test('voucher anchors use creation order and an ID tie breaker',()=>{
 assert.equal(voucherPrecedingFilter({id:'abc',created_at:'2026-12-06T00:00:00Z'}),'created_at.gt."2026-12-06T00:00:00Z",and(created_at.eq."2026-12-06T00:00:00Z",id.lt."abc")');
});
