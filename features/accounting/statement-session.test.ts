import test from 'node:test';
import assert from 'node:assert/strict';
import {readStatementSession,writeStatementSession} from './statement-session';
const defaults={account:'',auxiliary:'',from:'2026-01-01',to:'2026-12-04',showCreator:'true',showCampaign:'true'};
test('refresh restores selected account, dates, options and open preview',()=>{
 const filters={...defaults,account:'112001',auxiliary:'bank-1',showCampaign:'false'};
 const state={filters,applied:filters,submitted:true,screenVisible:false,previewOpen:true,page:2};
 assert.deepEqual(readStatementSession(writeStatementSession(state),defaults),state);
 assert.equal(readStatementSession(writeStatementSession({...state,previewOpen:false}),defaults)?.previewOpen,false);
});
test('unsubmitted selection survives without loading or opening a report',()=>{
 const filters={...defaults,account:'121001'};
 const restored=readStatementSession(writeStatementSession({filters,applied:defaults,submitted:false,previewOpen:false,page:0}),defaults)!;
 assert.equal(restored.filters.account,'121001');assert.equal(restored.submitted,false);assert.equal(restored.previewOpen,false);
});
test('changed draft remains distinct from last applied selection and cannot reopen a misleading preview',()=>{
 const restored=readStatementSession(writeStatementSession({filters:{...defaults,account:'112001'},applied:{...defaults,account:'121001'},submitted:true,previewOpen:true,page:0}),defaults)!;
 assert.equal(restored.filters.account,'112001');assert.equal(restored.applied.account,'121001');assert.equal(restored.previewOpen,false);
});
test('invalid or obsolete session falls back safely; unknown stored data is not restored',()=>{
 assert.equal(readStatementSession('broken',defaults),null);
 assert.equal(readStatementSession('{"version":0}',defaults),null);
 assert.equal(readStatementSession(JSON.stringify({version:1,filters:{account:1},applied:{}}),defaults),null);
 const state=readStatementSession(JSON.stringify({version:1,filters:{account:'112001',ledgerRows:['private']},applied:{account:'112001'},submitted:true,page:-1}),defaults)!;
 assert.equal(state.page,0);assert.equal('ledgerRows' in state.filters,false);assert.equal(state.filters.showCreator,'true');
});

test('preview does not enable on-screen results, including after close and refresh',()=>{
 for(const previewOpen of [true,false]){
 const state={filters:defaults,applied:defaults,submitted:true,screenVisible:false,previewOpen,page:0};
 assert.equal(readStatementSession(writeStatementSession(state),defaults)?.screenVisible,false);
 assert.equal(readStatementSession(writeStatementSession({...state,screenVisible:true}),defaults)?.screenVisible,true);
 }
});
