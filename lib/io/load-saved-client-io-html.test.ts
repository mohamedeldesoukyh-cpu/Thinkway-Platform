import assert from "node:assert/strict";
import {test} from "node:test";
import {loadSavedClientIoHtml,loadApprovedClientIoHtml} from "./load-saved-client-io-html";

function client(data: unknown, error: unknown = null, file: string | null = null) {
  const query = {select(){return query;},eq(){return query;},async maybeSingle(){return {data,error};}};
  return {from(){return query;},storage:{from(){return {async download(){return {data:file === null ? null : new Blob([file]),error:null};}};}}} as never;
}
test("accepted IO snapshot is returned byte-for-byte without regeneration", async () => {
  const html = '<html><body>Accepted total 349,409.99</body></html>';
  assert.equal(await loadSavedClientIoHtml(client({terms_html:html}),"accepted"),html);
});
test("legacy saved HTML uses the saved storage artifact", async () => {
  assert.equal(await loadSavedClientIoHtml(client({terms_html:null,generated_html_url:'saved.html'},null,'Original saved version'),"legacy"),'Original saved version');
});
test("missing or inaccessible saved IO never falls back to live values", async () => {
  await assert.rejects(loadSavedClientIoHtml(client(null),"missing"),/No saved document/);
  await assert.rejects(loadSavedClientIoHtml(client(null,{message:'Denied'}),"denied"),/Unable to load/);
});

 test("approved historical preview adds recorded approval without changing amounts",async()=>{
 const html='<html><body>Original total 349,409.99</body></html>';
 const rendered=await loadApprovedClientIoHtml(client({terms_html:html,status:'approved',approved_at:'2026-12-10T17:17:00Z'}),'accepted');
 assert.match(rendered,/data-io-approval="approved"/);assert.match(rendered,/Original total 349,409.99/);assert.match(rendered,/10 Dec 2026/);
 });
 test("signed preview returns exact signed evidence, never newly calculated values",async()=>{
 const signed='<html><body>Signed immutable IO</body></html>';
 assert.equal(await loadApprovedClientIoHtml(client({status:'approved',client_io_signatures:{signed_html:signed},terms_html:'unsigned'}),'signed'),signed);
 });
 test("unsigned document is never stamped approved",async()=>{
 assert.equal(await loadApprovedClientIoHtml(client({status:'sent',terms_html:'Original draft'}),'sent'),'Original draft');
 });
