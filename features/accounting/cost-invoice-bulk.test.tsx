import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {CostInvoiceGroups,costStatusLabel} from './cost-invoice-groups';
import {CostInvoiceBulk} from './cost-invoice-bulk';
import {costInvoiceCsv,postReviewedCosts,type BulkCost,type CostFx} from './cost-invoice-bulk-model';

const row:BulkCost={id:'draft1',number:'IC-2026-000038',supplier_number:null,vendor_code:'10',vendor_name:'Creator',document_date:'2026-12-05',net:100,tax:14,currency:'EGP',status:'draft',version:7,description:'Agreed creator cost',supporting_reference:'Vendor IO',client_name:'Client',campaign_id:'camp',campaign_name:'Campaign',campaign_number:'TW-2026-0008'};
const fx:CostFx={rate:'1',base:'EGP',net:'100',tax:'14',total:'114'};
test('supplier follow-up can be chosen before selecting costs and locks while loading',()=>{
 for(const loading of [false,true]){
  const html=renderToStaticMarkup(<CostInvoiceBulk rows={[row]} company="company" canManage loading={loading} onReview={()=>{}} onBusyChange={()=>{}} onPosted={()=>{}}/>);
  const select=html.match(/<select aria-label="Supplier invoice follow-up"[^>]*>([\s\S]*?)<\/select>/)?.[0];
  assert.ok(select);
  assert.equal(/<select[^>]*disabled/.test(select),loading);
  assert.doesNotMatch(select,/<option[^>]*disabled/);
  assert.match(html,/0 selected/);
 }
});
test('bulk posting excludes already posted costs and keeps individual failures isolated',async()=>{
 const calls:unknown[]=[];
 const result=await postReviewedCosts('company',[{row,fx},{row:{...row,id:'failed'},fx},{row:{...row,id:'posted',status:'internal'},fx},{row:{...row,id:'draft2'},fx}],async(operation,value)=>{calls.push({operation,value});if((value as {id:string}).id==='failed')throw new Error('Cost invoice changed. Reload.');});
 assert.deepEqual(result.posted,['draft1','draft2']);
 assert.deepEqual(result.failures,[{id:'failed',message:'Cost invoice changed. Reload.'},{id:'posted',message:'Only saved drafts can be approved.'}]);
 assert.equal(calls.length,3);assert.deepEqual(calls[0],{operation:'cost-post',value:{company:'company',id:'draft1',version:7,rate:'1'}});
});
test('export keeps only supplied selections, short references and formula-safe cells',()=>{
 const csv=costInvoiceCsv([{...row,vendor_name:'=HYPERLINK("bad")',campaign_name:'Campaign, with comma'}]);
 assert.match(csv,/IC-26-38/);assert.match(csv,/Camp#26-8/);assert.match(csv,/"114"/);
 assert.match(csv,/"'=HYPERLINK\(""bad""\)"/);assert.match(csv,/"Campaign, with comma"/);
 assert.equal(csv.split('\r\n').length,2);assert.equal(row.number,'IC-2026-000038');
});
test('group selection renders row and campaign controls with clear posted status',()=>{
 const html=renderToStaticMarkup(<CostInvoiceGroups rows={[{...row,status:'internal'}]} onReview={()=>{}} selection={{ids:new Set([row.id]),disabled:false,toggle:()=>{}}}/>);
 assert.match(html,/Select campaign Campaign/);assert.match(html,/Select IC-26-38/);
 assert.equal(html.match(/checked=""/g)?.length,2);
 assert.match(html,/Posted - supplier invoice pending/);
 assert.equal(costStatusLabel('draft'),'Draft - not posted');
});
import {expectationTargets,updateCostExpectations} from './cost-invoice-bulk-model';
test('bulk invoice follow-up updates only eligible internal costs, preserving versions and isolating failures',async()=>{
 const pending={...row,status:'internal'};
 const rows=[pending,{...pending,id:'failed'},{...pending,id:'done',supplier_invoice_not_expected:true},{...row,id:'draft'},{...pending,id:'supplier',supplier_number:'123'},{...pending,id:'reversed',status:'reversed'}];
 const calls:unknown[]=[];
 const result=await updateCostExpectations('company',rows,true,'  Supplier confirmed  ',async(operation,value)=>{calls.push({operation,value});if((value as {id:string}).id==='failed')throw new Error('Reload changed cost');});
 assert.deepEqual(result,{updated:['draft1'],failures:[{id:'failed',message:'Reload changed cost'}],skipped:4});
 assert.deepEqual(calls[0],{operation:'cost-invoice-expectation',value:{company:'company',id:'draft1',version:7,notExpected:true,reason:'Supplier confirmed'}});
 assert.deepEqual(expectationTargets(rows,false).map(r=>r.id),['done']);
 const undo=await updateCostExpectations('company',rows,false,'Invoice now expected',async()=>{});assert.deepEqual(undo.updated,['done']);
 await assert.rejects(updateCostExpectations('company',rows,true,' ',async()=>assert.fail('must not write')),/reason/);
});
