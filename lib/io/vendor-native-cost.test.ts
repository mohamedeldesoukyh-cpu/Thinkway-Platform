import assert from 'node:assert/strict';
import {test} from 'node:test';
import {resolveVendorIoLineAmount,resolveVendorIoLineCurrency,nativeVendorIoRows} from './vendor-io-line-amount';
const line={currency_code:'EGP',cost_before_vat:297600,cost_received:20000,cost_received_currency:'AED',fx_rate:14.88,revenue_before_vat:554000};
test('creator payable stays AED while client revenue stays EGP',()=>{assert.equal(resolveVendorIoLineAmount(line),20000);assert.equal(resolveVendorIoLineCurrency(line),'AED');assert.equal(line.revenue_before_vat,554000);});
test('existing EGP vendor IO revision retains issued currency',()=>assert.equal(resolveVendorIoLineAmount(line,'EGP'),297600));
test('native zero cost never falls back to client revenue',()=>assert.equal(resolveVendorIoLineAmount({...line,cost_received:0}),0));
test('three native deliverable shares retain the exact package and tax totals',()=>{
 const rows=nativeVendorIoRows([1,2,3].map(()=>({campaign_line_id:'line',quantity:1,total_cost:99200,cost_before_vat:99200,cost_vat_amount:13888})),new Map([['line',line]]),'AED');
 assert.equal(rows.reduce((s,r)=>s+r.total_cost,0),20000);assert.equal(rows.reduce((s,r)=>s+r.cost_vat_amount,0),2800);assert.deepEqual(rows.map(r=>r.total_cost),[6666.67,6666.66,6666.67]);
});
test('existing EGP IO document shares remain unchanged',()=>{
 const rows=[{campaign_line_id:'line',quantity:1,total_cost:297600,cost_before_vat:297600}];assert.deepEqual(nativeVendorIoRows(rows,new Map([['line',line]]),'EGP'),rows);
});
