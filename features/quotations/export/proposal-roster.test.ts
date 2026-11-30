import assert from "node:assert/strict";
import { proposalRosterEntries, proposalDeliverablePoints, proposalRosterPages } from "./proposal-roster";
import type { QuotationDocCreatorGroup } from "./quotation-document";
const group = (rows: unknown[]) => ({creator:"Creator",rows}) as QuotationDocCreatorGroup;
const entries = proposalRosterEntries([group([
  {option:"Deliverables",serviceDescription:"Deliverables · 1× IG Reel + 1× Mirrored TT"},
  {option:"Additional Service",serviceDescription:"Additional Service · 1× Boosting · 1 month"},
])]);
assert.equal(entries.length, 1);
assert.deepEqual(proposalDeliverablePoints(entries[0].scope), ["Deliverables: 1× IG Reel", "1× Mirrored TT", "Additional Service: 1× Boosting · 1 mo"]);
const alternatives = proposalRosterEntries([group([
  {option:"Option 1",serviceDescription:"1× Instagram Reel"},
  {option:"Option 2",serviceDescription:"2× TikTok Video"},
])]);
assert.deepEqual(proposalDeliverablePoints(alternatives[0].scope), ["Option 1: 1× IG Reel", "Option 2: 2× TT Video"]);
assert.equal(proposalRosterEntries([group([{option:"Deliverables",serviceDescription:"Deliverables · —"}])])[0].scope,"Scope pending");
const longScope = "Extended usage on client channels ".repeat(40).trim();
const longEntries = proposalRosterEntries([group([{serviceDescription:longScope}])]);
assert.ok(longEntries.length > 1);
assert.ok(longEntries.every(entry => entry.scope.length <= 320));
assert.equal(longEntries.map(entry => entry.scope).join(" "),longScope);
assert.equal(longEntries[0].continued,false);
assert.ok(longEntries.slice(1).every(entry => entry.continued));
const pages = proposalRosterPages(Array.from({length:30},() => group([{serviceDescription:longScope}])),true,4);
assert.ok(pages.length > 1);
assert.equal(pages.flat().length,longEntries.length * 30);
console.log("proposal-roster tests passed");
