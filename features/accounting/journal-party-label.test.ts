import assert from 'node:assert/strict';
import { test } from 'node:test';
import { journalPartyLabels } from './journal-party-label';

const line = {client_id:null,vendor_id:'creator',client_code:null,vendor_code:'INF-009260'};
test('posted journal resolves the creator name once for both cost and payable lines', async () => {
  let calls=0;
  const labels=await journalPartyLabels([line,line],async(kind,id)=>{
    calls++;assert.equal(kind,'vendor');assert.equal(id,'creator');
    return [{id,code:'211052',name:'Coach Ghofran foad (@coach_ghofran) • Instagram photos and videos'}];
  });
  assert.deepEqual(labels,['211052 · Coach Ghofran foad','211052 · Coach Ghofran foad']);
  assert.equal(calls,1);
  assert.equal(line.vendor_code,'INF-009260');
});
test('missing parties retain readable unpadded codes; clients and vendors remain distinct',async()=>{
  const labels=await journalPartyLabels([line,{...line,vendor_id:null},{...line,client_id:'creator',client_code:'CLT-000002',vendor_id:null}],async(kind,id)=>kind==='client'?[{id,code:'CLT-000002',name:'Client'}]:[]);
  assert.deepEqual(labels,['9260','9260','2 · Client']);
});
test('lookup failures are surfaced instead of silently showing a code as a name',async()=>{
  await assert.rejects(journalPartyLabels([line],async()=>{throw Error('Access denied');}),/Access denied/);
});

test('represented creators show the agency legal name without rewriting it',async()=>{
  const labels=await journalPartyLabels([line],async()=>[{id:'creator',code:'211052',name:'Agency — Option 1',is_agency:true}]);
  assert.deepEqual(labels,['211052 · Agency — Option 1']);
});
