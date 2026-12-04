import assert from "node:assert/strict";
import test from "node:test";
import { buildMediaFinancialBuckets, type MediaBucketInput } from "./media-financial-buckets";
import { buildOverviewReport, parseOverviewFilters } from "@/lib/reports/overview/overview-report";
import { buildCustomReport } from "@/lib/reports/custom/custom-report";
import { makeCreatorFx } from "@/lib/commercial/creator-fx";

const input: MediaBucketInput = {
  today: "2026-12-03", rates: new Map([["EGP",1],["USD",50]]), campaignCurrencies: new Map([["c","EGP"]]),
  lines: [{id:"l",campaign_header_id:"c",currency_code:"EGP",revenue_before_vat:1000,cost_before_vat:600}],
  deliverables: [{id:"d",campaign_line_id:"l",quantity:2,live_date:null,revenue_before_vat:1000,cost_before_vat:600,usage_rights_amount:0,usage_rights_cost:0,agency_fee_amount:0}],
  posts: [{id:"p1",assignment_deliverable_id:"d",status:"posted",live_date:"2026-12-01",revenue_before_vat:500,cost_before_vat:300},
    {id:"p2",assignment_deliverable_id:"d",status:"draft",live_date:null,revenue_before_vat:500,cost_before_vat:300}], publications: [],
  invoices: [{id:"i",campaign_header_id:"c",currency:"EGP",status:"sent",issue_date:"2026-12-02"}],
  invoiceItems: [{id:"ii",invoice_id:"i",campaign_line_id:"l",assignment_post_schedule_id:"p1",revenue_before_vat:250}],
};
const totals = (source: MediaBucketInput) => {
  const events = buildMediaFinancialBuckets(source);
  const sum = (key: "revenue" | "cost" | "actualRevenue" | "actualCost" | "accruedRevenue" | "accruedCost" | "bihRevenue" | "bihCost") => Math.round(events.reduce((s,e)=>s+e[key],0)*100)/100;
  assert.equal(sum("revenue"),sum("actualRevenue")+sum("accruedRevenue")+sum("bihRevenue"));
  assert.equal(sum("cost"),sum("actualCost")+sum("accruedCost")+sum("bihCost"));
  return [sum("actualRevenue"),sum("accruedRevenue"),sum("bihRevenue"),sum("actualCost"),sum("accruedCost"),sum("bihCost")];
};
test("partly live and partly invoiced: Actual, ACC and BIH partition revenue and matching costs",()=>{
  assert.deepEqual(totals(input),[250,250,500,150,150,300]);
});
test("invoice and payment alone never recognize unfinished service or clear another post's ACC",()=>{
  assert.deepEqual(totals({...input,invoiceItems:[{...input.invoiceItems![0],assignment_post_schedule_id:"p2",revenue_before_vat:500}]}),[0,500,500,0,300,300]);
  assert.deepEqual(totals({...input,posts:input.posts.map(p=>({...p,status:"draft",live_date:null})),invoices:input.invoices!.map(i=>({...i,status:"paid"}))}),[0,0,1000,0,0,600]);
});
test("void, regenerated, future and undated invoices do not clear ACC",()=>{
  for(const patch of [{status:"void"},{regeneration_status:"regenerated"},{issue_date:"2026-12-04"},{issue_date:null}]) {
    assert.deepEqual(totals({...input,invoices:input.invoices!.map(i=>({...i,...patch}))}),[0,500,500,0,300,300]);
  }
});
test("assignment invoice installments allocate to all units; advance-invoiced units remain BIH",()=>{
  assert.deepEqual(totals({...input,invoiceItems:[{...input.invoiceItems![0],assignment_post_schedule_id:null,revenue_before_vat:500}]}),[250,250,500,150,150,300]);
});
test("foreign invoice amounts and excess invoices cannot exceed scoped service value",()=>{
  assert.deepEqual(totals({...input,invoices:input.invoices!.map(i=>({...i,currency:"USD"})),invoiceItems:[{...input.invoiceItems![0],revenue_before_vat:5}]}),[250,250,500,150,150,300]);
  assert.deepEqual(totals({...input,invoiceItems:[{...input.invoiceItems![0],revenue_before_vat:9000}]}),[500,0,500,300,0,300]);
});
test("cancellation, future service and assignment live date respect recognition boundaries",()=>{
  assert.deepEqual(totals({...input,lines:input.lines.map(l=>({...l,status:"cancelled"}))}),[0,0,0,0,0,0]);
  assert.deepEqual(totals({...input,lines:input.lines.map(l=>({...l,metadata:{went_live:true,went_live_date:"2026-12-04"}}))}),[0,0,1000,0,0,600]);
  assert.deepEqual(totals({...input,lines:input.lines.map(l=>({...l,metadata:{went_live:true,went_live_date:"2026-12-01"}}))}),[250,750,0,150,450,0]);
});
test("workspace assignments without deliverables stay BIH until marked live",()=>{
  assert.deepEqual(totals({...input,deliverables:[],posts:[]}),[0,0,1000,0,0,600]);
});
test("overview, custom reports and original-currency views agree on classification",()=>{
  const source = {...input,headers:[{id:"c",name:"Campaign",status:"active",start_date:null,currency_code:"EGP",client_id:null,brand_id:null,client:null,brand:null}],filters:parseOverviewFilters({},input.today)};
  const row=buildOverviewReport(source).rows[0];
  assert.deepEqual([row.revenue,row.accruedRevenue,row.bihRevenue,row.cost,row.accruedCost,row.bihCost],[250,250,500,150,150,300]);
  const native=buildCustomReport(source,"Foreign").rows[0];
  assert.deepEqual(native.cells.revenue,{EGP:250}); assert.deepEqual(native.cells.bihRevenue,{EGP:500});
  assert.equal(buildOverviewReport({...source,filters:{...source.filters,activity:"bih"}}).rows.length,1);
  assert.equal(buildOverviewReport({...source,filters:{...source.filters,from:"2026-12-01",to:"2026-12-01"}}).rows[0].bihRevenue,0);
});

test("negotiated FX preserves invoice coverage and native-currency partitions", () => {
  const source = {...input,
    lines: input.lines.map(line => ({...line, currency_code:"USD", revenue_fx_override:makeCreatorFx("USD","EGP",60,1)})),
    invoices: input.invoices!.map(invoice => ({...invoice,currency:"USD"})),
  };
  assert.deepEqual(totals(source),[15000,15000,30000,7500,7500,15000]);
  const report = buildCustomReport({...source, headers:[{id:"c",name:"Campaign",status:"active",start_date:null,currency_code:"EGP",client_id:null,brand_id:null,client:null,brand:null}], filters:parseOverviewFilters({},input.today)}, "Foreign");
  assert.deepEqual(report.rows[0].cells.revenue,{USD:250});
  assert.deepEqual(report.rows[0].cells.accruedRevenue,{USD:250});
  assert.deepEqual(report.rows[0].cells.bihRevenue,{USD:500});
  assert.deepEqual(totals({...source,invoiceItems:[{...source.invoiceItems![0],revenue_before_vat:500}]}),[30000,0,30000,15000,0,15000]);
});

test("an advance invoice on another assignment cannot offset completed uninvoiced work", () => {
  const source = {...input, lines:[...input.lines,{...input.lines[0],id:"advance"}],
    invoiceItems:[{...input.invoiceItems![0],campaign_line_id:"advance",assignment_post_schedule_id:null,revenue_before_vat:1000}],
  };
  assert.deepEqual(totals(source),[0,500,1500,0,300,900]);
});
