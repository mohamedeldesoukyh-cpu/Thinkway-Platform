import test from 'node:test';
import assert from 'node:assert/strict';
import {consolidateReceiptLines,type ReceiptLedgerLine} from './consolidate-receipts';
import {applyRunningBalance,sortLedgerLines} from './ledger-utils';
const row:ReceiptLedgerLine={date:'2026-11-25',document_number:'RV-26-1',receipt_id:'voucher-1',campaign_name:'Limitless August',invoice_number:'INV-26-6',receipt_description:'Bank ref ABC',credit:501012.12,debit:0,currency:'EGP',kind:'payment'};
test('one receipt consolidates three allocations and lists every settled invoice',()=>{
 const result=consolidateReceiptLines([row,{...row,credit:599168.30,invoice_number:'INV-26-3'},{...row,credit:131670,invoice_number:'INV-26-4',campaign_name:'Limitless September'}]);
 assert.equal(result.length,1);assert.equal(result[0].credit,1231850.42);
 assert.equal(result[0].document_number,'Rev-26-1');
 assert.equal(result[0].campaign_name,'Bank ref ABC / Settles INV-26-6, INV-26-3, INV-26-4 / Limitless August / Limitless September');
 assert.equal(applyRunningBalance(sortLedgerLines(result),'ar')[0].balance,-1231850.42);
});
test('different vouchers, currencies, dates and unlinked legacy payments stay separate',()=>{
 const rows=[row,{...row,receipt_id:'voucher-2'},{...row,currency:'USD'},{...row,date:'2026-11-26'},{...row,receipt_id:null},{...row,receipt_id:null}];
 assert.equal(consolidateReceiptLines(rows).length,6);
});
