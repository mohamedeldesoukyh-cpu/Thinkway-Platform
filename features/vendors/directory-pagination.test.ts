import assert from "node:assert/strict";
import { test } from "node:test";
import { paginateCreatorDirectory } from "./directory-pagination";
const creators = Array.from({length:65},(_,i)=>({id:i,completeness_score:i<30?100:i===30?null:80}));
test("tabs partition the full directory and keep summaries independent of pagination",()=>{
 const incomplete=paginateCreatorDirectory(creators,"incomplete",2,25);
 assert.equal(incomplete.completedCount,30);assert.equal(incomplete.incompleteCount,35);
 assert.equal(incomplete.summaryVendors.length,35);assert.equal(incomplete.vendors.length,10);
 assert.equal(incomplete.vendors[0].id,55);
 const complete=paginateCreatorDirectory(creators,"completed",1,100);
 assert.equal(complete.vendors.length,30);assert.equal(complete.totalPages,1);
 assert.ok(complete.vendors.every(v=>v.completeness_score===100));
});
test("invalid sizes and stale pages are safe, including empty tabs",()=>{
 assert.equal(paginateCreatorDirectory(creators,"completed",99,999).page,3);
 assert.equal(paginateCreatorDirectory(creators,"completed",99,999).pageSize,10);
 const empty=paginateCreatorDirectory([],"completed",99,25);
 assert.equal(empty.page,1);assert.equal(empty.totalPages,1);assert.equal(empty.total,0);
});
