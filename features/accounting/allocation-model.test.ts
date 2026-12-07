import test from 'node:test';import assert from 'node:assert/strict';
import { allocationForAmount,automaticAllocation,unallocated,type OpenItem } from './allocation-model';
const invoice=(id:string,date:string,due:string|null,outstanding:string):OpenItem=>({id,number:id,date,due,outstanding,total:outstanding,settled:'0',currency:'USD',account:'121001'});
test('Automatic allocation uses oldest due date and partially settles the final invoice',()=>{
 const rows=[invoice('B','2026-01-01','2026-02-10','40.25'),invoice('A','2026-01-02','2026-02-01','80'),invoice('C','2025-12-01',null,'100')];
 assert.deepEqual(automaticAllocation('100.01',rows),[{id:'A',amount:'80.00'},{id:'B',amount:'20.01'}]);assert.equal(unallocated('100.01',automaticAllocation('100.01',rows)),'0.00');
});
test('Excess receipt remains an exact advance and does not overpay invoices',()=>{const lines=automaticAllocation('123456789012.34',[invoice('A','2026-01-01',null,'0.01')]);assert.equal(unallocated('123456789012.34',lines),'123456789012.33');});
test('Manual allocation exposes an over-allocation instead of silently changing amounts',()=>{assert.equal(unallocated('10',[{id:'A',amount:'10.01'}]),'-0.01');assert.throws(()=>automaticAllocation('0',[]));});
test('Manual invoice choices survive total changes, including Media handoffs',()=>{
 const lines=[{id:'B',amount:'30.00'}];
 assert.equal(allocationForAmount('90','manual',[invoice('A','2026-01-01',null,'80'),invoice('B','2026-02-01',null,'70')],['A'],lines),lines);
 assert.equal(allocationForAmount('90',undefined,[],[],lines),lines);
});
test('Automatic mode distributes edited payment and receipt totals over multiple invoices',()=>{
 const items=[invoice('B','2026-02-01',null,'70'),invoice('A','2026-01-01',null,'80')];
 assert.deepEqual(allocationForAmount('100','automatic',items,[],[]),[{id:'A',amount:'80.00'},{id:'B',amount:'20.00'}]);
 assert.deepEqual(allocationForAmount('20','automatic',items,[],[]),[{id:'A',amount:'20.00'}]);
 assert.equal(unallocated('200',allocationForAmount('200','automatic',items,[],[])),'50.00');
 assert.deepEqual(allocationForAmount('','automatic',items,[],[]),[]);
});
test('Media selection excludes other invoices and refund allocation retains its sign',()=>{
 const items=[invoice('A','2026-01-01',null,'80'),invoice('B','2026-02-01',null,'70')];
 assert.deepEqual(allocationForAmount('100','media',items,['B'],[]),[{id:'B',amount:'70.00'}]);
 assert.deepEqual(allocationForAmount('-100','automatic',items,[],[]),[{id:'A',amount:'-80.00'},{id:'B',amount:'-20.00'}]);
});
