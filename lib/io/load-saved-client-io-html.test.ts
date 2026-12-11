import assert from "node:assert/strict";
import {test} from "node:test";
import {loadSavedClientIoHtml} from "./load-saved-client-io-html";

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
