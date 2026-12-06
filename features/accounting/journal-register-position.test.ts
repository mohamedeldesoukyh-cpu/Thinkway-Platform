import test from 'node:test';
import assert from 'node:assert/strict';
import {journalPrecedingFilter} from './journal-register-position';
const base={id:'00000000-0000-0000-0000-000000000061',created_at:'2026-12-06T08:00:00+00:00'};
test('locates linked numbered journals in the same complete register order',()=>{
 const filter=journalPrecedingFilter({...base,voucher_number:'JV-2026-000141'});
 assert.equal(filter,'created_at.gt."2026-12-06T08:00:00+00:00",and(created_at.eq."2026-12-06T08:00:00+00:00",voucher_number.gt."JV-2026-000141"),and(created_at.eq."2026-12-06T08:00:00+00:00",voucher_number.eq."JV-2026-000141",id.lt."00000000-0000-0000-0000-000000000061")');
});
test('unnumbered drafts follow numbered journals on equal timestamps',()=>{
 const filter=journalPrecedingFilter({...base,voucher_number:null});
 assert.ok(filter.includes('voucher_number.not.is.null'));
 assert.ok(filter.includes('voucher_number.is.null,id.lt.'));
 assert.ok(!filter.includes('voucher_number.eq.null'));
});
test('quoted voucher content remains one PostgREST value',()=>{
 const number='QA,"quoted"\\reference';
 const filter=journalPrecedingFilter({...base,voucher_number:number});
 assert.ok(filter.includes('voucher_number.eq.'+JSON.stringify(number)+',id.lt.'));
});
