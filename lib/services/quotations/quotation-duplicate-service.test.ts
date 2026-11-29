import "./approved-quotation-immutability.env";
import assert from "node:assert/strict";
import { test } from "node:test";
import { quotationCopyHeader, quotationCopyItems, duplicateQuotationDocument } from "./quotation-duplicate-service";
import { insertVersionedQuotation } from "./repositories/quotation-repository";

test("new version keeps its ancestry but starts without an inherited campaign transfer", async () => {
  let inserted: Record<string, unknown> = {};
  const client = { from: () => ({ insert: (value: Record<string, unknown>) => {
    inserted = value;
    return { select: () => ({ single: async () => ({ data: { id: "new-version" }, error: null }) }) };
  } }) };
  await insertVersionedQuotation(client as never, { id: "original", name: "Campaign quote", campaign_header_id: "existing-campaign", client_id: "client" }, {
    userId: "user", nextVersion: 2, versionSerial: "QT-26-20-V2", issueDate: "2026-11-29", validityDate: "2026-12-14",
  });
  assert.equal(inserted.campaign_header_id, null);
  assert.equal(inserted.parent_quotation_id, "original");
  assert.equal(inserted.status, "draft");
  assert.equal(inserted.client_id, "client");
});

test("copy starts an independent draft while retaining commercial content and presentation order", () => {
  const source = { name: "Option A", status: "approved", serial_number: "QT-26-1", campaign_header_id: "camp",
    approved_by: "approver", client_signed_at: "yesterday", shared_with_client: true, parent_quotation_id: "parent",
    client_id: "client", currency: "USD", terms: "Terms", metadata: { creatorListOrder: ["old"], showOriginalCurrency: true, approval: "approved" } };
  const copy = quotationCopyHeader(source, new Map([["old", "new"]])) as Record<string, any>;
  assert.equal(copy.name, "Option A (Copy)"); assert.equal(copy.status, "draft");
  assert.equal(copy.campaign_header_id, null); assert.equal(copy.client_id, "client");
  assert.equal(copy.currency, "USD"); assert.equal(copy.terms, "Terms");
  for (const key of ["serial_number", "approved_by", "client_signed_at", "parent_quotation_id"]) assert.equal(copy[key], undefined);
  assert.equal(copy.shared_with_client, false); assert.deepEqual(copy.metadata.creatorListOrder, ["new"]);
  assert.equal(copy.metadata.approval, undefined); assert.equal(source.status, "approved");
});

test("copies all option prices and fees with new item/package identities", () => {
  const rows = [1, 2].map(n => ({ id: `old${n}`, quotation_id: "source", collapse_group_id: "group", source_shortlist_item_id: "sl",
    option_number: 2, cost: 100, revenue: 150, af_pct: 10, af_value: 15, cost_fx_override: "custom", deliverables: [{ quantity: 2 }] }));
  const copied = quotationCopyItems(rows, "copy", new Map([["old1", "new1"], ["old2", "new2"]]));
  assert.equal(copied[0].id, "new1"); assert.equal(copied[1].id, "new2");
  assert.equal(copied[0].quotation_id, "copy"); assert.equal(copied[0].source_shortlist_item_id, null);
  assert.notEqual(copied[0].collapse_group_id, "group"); assert.equal(copied[0].collapse_group_id, copied[1].collapse_group_id);
  for (const key of ["cost", "revenue", "af_pct", "af_value", "cost_fx_override", "deliverables", "option_number"]) assert.deepEqual(copied[0][key as keyof typeof copied[0]], rows[0][key as keyof typeof rows[0]]);
});

test("copied service rows retain custom descriptions and recover legacy deliverable descriptions", () => {
  const rows = [
    { id: "custom", service_description: "Custom scope\nحقوق الاستخدام", deliverables: [{ service_description: "Stale child text" }] },
    { id: "legacy", service_description: null, deliverables: [{ service_description: "1× IG Reel" }, { service_description: "1× IG Reel" }, { service_description: "1× Mirrored TT" }] },
    { id: "blank", service_description: "  ", deliverables: [{ service_description: "Event coverage" }] },
    { id: "empty", service_description: null, deliverables: [] },
  ];
  const before = structuredClone(rows);
  const copied = quotationCopyItems(rows, "copy", new Map(rows.map(row => [row.id, `new-${row.id}`])));
  assert.deepEqual(copied.map(row => row.service_description), [
    "Custom scope\nحقوق الاستخدام", "1× IG Reel · 1× Mirrored TT", "Event coverage", null,
  ]);
  assert.deepEqual(rows, before, "copying must never modify source descriptions");
  assert.deepEqual(copied.map(row => row.deliverables), rows.map(row => row.deliverables));
});

function mockCopyClient(failItems = false, failRead = false) {
  const writes: {table:string; op:string; value:any}[] = [];
  let itemPages = 0;
  const client = { from(table:string) {
    let op = "read"; let value:any; let offset = 0; let id:string;
    const q:any = {};
    for (const method of ["select", "order"]) q[method] = () => q;
    q.eq = (_key:string,v:string) => { id=v; return q; };
    q.range = (start:number) => { offset=start; return q; };
    for (const method of ["insert", "delete"]) q[method] = (v:any) => { op=method; value=v; writes.push({table,op,value:v}); return q; };
    const result = () => {
      if (op === "delete") { writes[writes.length-1].value=id; return {data:null,error:null}; }
      if (op === "insert") return table === "quotations" ? {data:{id:"copy"},error:null} : {data:null,error:failItems ? {message:"insert failed"}:null};
      if (table === "quotations") return {data:{id:"source",name:"Example",status:"draft"},error:null};
      itemPages++;
      return {data:failRead ? null : Array.from({length:offset === 0 ? 1000 : 1},(_,i)=>({id:`line${offset+i}`,cost_egp:10,revenue_egp:20,af_value_egp:2,
        service_description: offset+i === 2 ? "Custom creator scope" : null,
        deliverables: [{service_description:"Legacy creator scope"}]})),error:failRead?{message:"read failed"}:null};
    };
    q.single = async()=>result(); q.then = (resolve:any)=>Promise.resolve(result()).then(resolve);
    return q;
  }};
  return {client:client as never,writes,pages:()=>itemPages};
}

test("full copy paginates beyond 1000 items and computes fees-inclusive source amounts", async()=>{
  const m=mockCopyClient(); const result=await duplicateQuotationDocument(m.client,"user","source");
  assert.equal(result.ok,true); assert.equal(m.pages(),2);
  assert.equal(m.writes.find(w=>w.table==="quotation_items")?.value.length,1001);
  const copied = m.writes.find(w=>w.table==="quotation_items")!.value;
  assert.equal(copied[2].service_description,"Custom creator scope");
  assert.equal(copied[1000].service_description,"Legacy creator scope");
  const header=m.writes.find(w=>w.table==="quotations")!.value;
  assert.equal(header.total_revenue_egp,20020); assert.equal(header.total_af_egp,2002);
});
test("failed item copy removes only the new draft and reports failure",async()=>{
  const m=mockCopyClient(true); const result=await duplicateQuotationDocument(m.client,"user","source");
  assert.equal(result.ok,false); assert.equal(m.writes.find(w=>w.op==="delete")?.value,"copy");
});
test("failed source read creates nothing",async()=>{
  const m=mockCopyClient(false,true); const result=await duplicateQuotationDocument(m.client,"user","source");
  assert.equal(result.ok,false); assert.equal(m.writes.length,0);
});

test("selected options create a separate quotation with only selected prices and no source writes", async()=>{
  const m=mockCopyClient(); const result=await duplicateQuotationDocument(m.client,"user","source",["line2","line1000","line2"]);
  assert.equal(result.ok,true);
  const rows=m.writes.find(w=>w.table==="quotation_items")!.value;
  assert.equal(rows.length,2); assert.ok(rows.every((r:any)=>r.quotation_id==="copy"));
  assert.deepEqual(rows.map((r:any)=>r.service_description),["Custom creator scope","Legacy creator scope"]);
  const header=m.writes.find(w=>w.table==="quotations")!.value;
  assert.equal(header.name,"Example (New option)"); assert.equal(header.total_revenue_egp,40); assert.equal(header.total_af_egp,4);
  assert.ok(m.writes.every(w=>w.op==="insert"));
});
test("empty or foreign selections cannot silently copy the whole quotation", async()=>{
  for (const selection of [[],["foreign"],["line1","foreign"]]) {
    const m=mockCopyClient(); const result=await duplicateQuotationDocument(m.client,"user","source",selection);
    assert.equal(result.ok,false); assert.equal(m.writes.length,0);
  }
});
