import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadInternalInvoiceAttachment } from './internal-invoice-attachment-server';

const invoice={number:'IC-2026-000028',document_date:'2026-07-26',vendor_code:'INF-009260',vendor_name:'Coach Ghofran',currency:'EGP',net:'20000',tax:'0',description:'Creator costs',supporting_reference:''};
function database(source:string|null, reversal:string|null, costResults:unknown[]) {
  const calls:{table:string;filters:Record<string,string>}[]=[];
  const db={from(table:string){
    const call={table,filters:{} as Record<string,string>};calls.push(call);
    const query={select(){return query;},eq(key:string,value:string){call.filters[key]=value;return query;},
      async single(){return {error:null,data:table==='tw_accounting_journals'?{company_id:'company',automatic_source:source,reference:invoice.number,reversal_of:reversal}:{name:'Thinkway'}};},
      async maybeSingle(){return {error:null,data:costResults.shift()??null};}};
    return query;
  }} as unknown as SupabaseClient;
  return {db,calls};
}
test('existing and legacy cost JVs resolve their persisted invoice without writing records',async()=>{
  const {db,calls}=database(null,null,[invoice]);
  const report=await loadInternalInvoiceAttachment(db,'journal');
  assert.equal(report?.sections[0].heading,'Internal invoice · IC-26-28');
  assert.deepEqual(calls[1].filters,{company_id:'company',journal_id:'journal'});
});
test('reversal follows the original journal and adjustment lookup stays company-scoped',async()=>{
  const reversed=database(null,'original',[invoice]);
  await loadInternalInvoiceAttachment(reversed.db,'reversal');
  assert.equal(reversed.calls[1].filters.journal_id,'original');
  const adjusted=database('cost_adjustment',null,[null,invoice]);
  await loadInternalInvoiceAttachment(adjusted.db,'adjustment');
  assert.deepEqual(adjusted.calls[2].filters,{company_id:'company',number:invoice.number});
});
test('unrelated transactions do not get invented internal invoices',async()=>{
  const {db,calls}=database(null,null,[null]);
  assert.equal(await loadInternalInvoiceAttachment(db,'manual'),null);
  assert.equal(calls.length,2);
});
