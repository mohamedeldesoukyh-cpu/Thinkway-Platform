import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadRecordIndex} from './record-navigation';
test('individual cost positions cross variable campaign page sizes',async()=>{
 const pages=[[{id:'a'},{id:'b'},{id:'c'}],[{id:'d'}],[{id:'e'},{id:'f'}]];
 const rows=await loadRecordIndex(async page=>({rows:pages[page],groupCount:21}),new AbortController().signal);
 assert.deepEqual(rows,[{id:'a',page:0},{id:'b',page:0},{id:'c',page:0},{id:'d',page:1},{id:'e',page:2},{id:'f',page:2}]);
});
test('empty filtered register has no navigation targets',async()=>{
 assert.deepEqual(await loadRecordIndex(async()=>({rows:[],groupCount:0}),new AbortController().signal),[]);
});
test('cancelled requests and changing registers cannot install a misleading index',async()=>{
 const c=new AbortController();c.abort();
 await assert.rejects(loadRecordIndex(async()=>({rows:[{id:'a'}],groupCount:1}),c.signal));
 await assert.rejects(loadRecordIndex(async()=>({rows:[{id:'a'}],groupCount:11}),new AbortController().signal),/register changed/);
});
