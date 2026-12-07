import assert from 'node:assert/strict';
import test from 'node:test';
import {receiptInvoices,receiptSelection} from './receipt-selection';
import {mediaSettlementUrl} from '../accounting/media-handoff';
import {groupReceiptHistory} from './receipt-history';
import type {CollectionPayment} from './redesign-data';
import type {CollectionInvoiceRow} from '@/lib/collections/queries/load-collection-invoices';
const rows = [
 {id:'1',client_id:'a',client_name:'Mind Share',campaign_name:'Spring',brand_name:'Bank',currency:'EGP',outstanding:100.1},
 {id:'2',client_id:'a',client_name:'Mind Share',campaign_name:'Summer',brand_name:'Bank',currency:'EGP',outstanding:200.2},
 {id:'3',client_id:'b',client_name:'Other',campaign_name:'Spring',brand_name:'Food',currency:'EGP',outstanding:50},
 {id:'4',client_id:'a',client_name:'Mind Share',campaign_name:'Spring',brand_name:'Bank',currency:'USD',outstanding:10},
 {id:'5',client_id:'a',client_name:'Mind Share',campaign_name:'Spring',brand_name:'Bank',currency:'EGP',outstanding:0},
] as CollectionInvoiceRow[];
test('client, campaign and brand filters work individually and together',()=>{
 assert.equal(receiptInvoices(rows,{client:'mind',campaign:'',brand:''}).length,3);
 assert.deepEqual(receiptInvoices(rows,{client:' MIND ',campaign:'summer',brand:'BANK'}).map(r=>r.id),['2']);
 assert.deepEqual(receiptInvoices(rows,{client:'',campaign:'',brand:'food'}).map(r=>r.id),['3']);
 assert.equal(receiptInvoices(rows,{client:'other',campaign:'summer',brand:''}).length,0);
});
test('receipt cannot mix clients or currencies and selection is deduplicated',()=>{
 assert.equal(receiptSelection(rows,['1','3']).valid,false);
 assert.equal(receiptSelection(rows,['1','4']).valid,false);
 assert.equal(receiptSelection(rows,[]).valid,false);
 assert.equal(receiptSelection(rows,['5']).valid,false);
 assert.deepEqual(receiptSelection(rows,['1','2','2']).selected.map(r=>r.id),['1','2']);
 assert.equal(receiptSelection(rows,['1','2']).total,300.3);
});
test('handoff preserves all selected invoices without trusting amounts',()=>{
 const url=new URL(mediaSettlementUrl({kind:'receipt',invoices:['1','2','1']}),'https://test.local');
 assert.deepEqual(url.searchParams.getAll('invoices'),['1','2']);
 assert.equal(url.searchParams.get('prepare'),'receipt');assert.equal(url.hash,'#receipts');
 assert.equal(url.searchParams.has('amount'),false);
});
test('one receipt history row groups allocations without merging separate receipts',()=>{
 const payments=[{id:'p1',invoice_id:'1',amount:100,settlement_id:'s1',settlement_number:'RC-26-1'},{id:'p2',invoice_id:'2',amount:200,settlement_id:'s1',settlement_number:'RC-26-1'},{id:'p3',invoice_id:'1',amount:10}] as CollectionPayment[];
 const grouped=groupReceiptHistory(payments);assert.equal(grouped.length,2);assert.equal(grouped[0].amount,300);assert.equal(grouped[0].document_number,'RC-26-1');assert.deepEqual(grouped[0].invoiceIds,['1','2']);
});
