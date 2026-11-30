import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LOCKED_PUBLICATION_METRIC_FIELDS, isPostedAccountingLock, persistMetricsWithOptionalMetadata } from "./locked-publication-metrics";
const lock = {code:"23514",message:"This assignment or shared campaign setting is locked by a posted Accounting document."};
function client(errors: ({code?:string;message:string}|null)[] = []) {
 const writes: Record<string, unknown>[] = [];
 const scopes: unknown[][] = [];
 const db = {from(table:string) {assert.equal(table,"campaign_publications");return {update(payload:Record<string,unknown>) {writes.push(payload);return {eq(key:string,value:string) {scopes.push([key,value]);return {eq(key:string,value:string) {scopes.push([key,value]);return Promise.resolve({error:errors.shift()??null});}};}};}};}};
 return {db:db as unknown as SupabaseClient,writes,scopes};
}
const input = {publicationId:"publication",campaignHeaderId:"campaign",payload:{views:12,metrics_refresh_status:"success",publication_date:"2026-11-30",thumbnail_url:"https://example.com/a.png"}};
test("locked metadata preserves successful counters and scopes both writes",async()=>{
 const c=client([null,lock]);await persistMetricsWithOptionalMetadata(c.db,input);
 assert.deepEqual(c.writes,[{views:12,metrics_refresh_status:"success"},{publication_date:"2026-11-30",thumbnail_url:"https://example.com/a.png"}]);
 assert.deepEqual(c.scopes,[["id","publication"],["campaign_header_id","campaign"],["id","publication"],["campaign_header_id","campaign"]]);
});
test("unlocked metadata is saved and counters-only uses one write",async()=>{
 const c=client();await persistMetricsWithOptionalMetadata(c.db,input);assert.equal(c.writes.length,2);
 const d=client();await persistMetricsWithOptionalMetadata(d.db,{...input,payload:{views:13}});assert.equal(d.writes.length,1);
});
test("metric errors and unrelated metadata errors remain failures",async()=>{
 await assert.rejects(persistMetricsWithOptionalMetadata(client([lock]).db,input),/locked/);
 await assert.rejects(persistMetricsWithOptionalMetadata(client([null,{message:"permission denied"}]).db,input),/permission denied/);
 assert.equal(isPostedAccountingLock({...lock,code:"42501"}),false);
});
test("unexpected finance or identity writes fail before any update",async()=>{
 for(const key of ["cost","currency","campaign_line_id","caption","status"]) {
  const c=client();await assert.rejects(persistMetricsWithOptionalMetadata(c.db,{...input,payload:{views:1,[key]:"changed"}}),/Unexpected/);assert.equal(c.writes.length,0);
 }
});
test("database exception and collector allow exactly the same fields",()=>{
 const sql=readFileSync(new URL("../../../supabase/migrations/20261130190000_posted_publication_metrics.sql",import.meta.url),"utf8");
 const arrays=[...sql.matchAll(/ARRAY\[([\s\S]*?)\]/g)];assert.equal(arrays.length,2);
 for(const match of arrays)assert.deepEqual([...match[1].matchAll(/'([^']+)'/g)].map(m=>m[1]),[...LOCKED_PUBLICATION_METRIC_FIELDS]);
});
