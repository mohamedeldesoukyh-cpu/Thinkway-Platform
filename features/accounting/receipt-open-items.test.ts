import {test} from 'node:test';
import assert from 'node:assert/strict';
import {availableReceiptItems} from './receipt-open-items';
import {automaticAllocation,type OpenItem} from './allocation-model';

const item=(id:string,outstanding:string):OpenItem=>({id,number:id,date:'2026-11-01',due:'2026-12-01',total:'100',settled:'0',outstanding,currency:'EGP',account:'121001'});
test('new receipts omit settled and overpaid invoices but retain a one-cent balance',()=>{
 const rows=availableReceiptItems([item('paid','0.00'),item('overpaid','-1.00'),item('open','50'),item('rounding','0.01')]);
 assert.deepEqual(rows.map(r=>r.id),['open','rounding']);
 assert.deepEqual(automaticAllocation('50.01',rows),[{id:'open',amount:'50.00'},{id:'rounding',amount:'0.01'}]);
});
test('edit list keeps restored capacity for this receipt alongside other open invoices',()=>{
 const rows=availableReceiptItems([{...item('own','100'),currentAllocation:'100'},item('other','20'),item('unrelated-settled','0')]);
 assert.deepEqual(rows.map(r=>r.id),['own','other']);
 assert.equal(rows[0].currentAllocation,'100');
});
