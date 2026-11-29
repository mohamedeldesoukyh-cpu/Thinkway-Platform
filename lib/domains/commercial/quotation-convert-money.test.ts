import assert from "node:assert/strict";
import { test } from "node:test";
import { quotationConvertMoney } from "./quotation-convert-money";
import { makeCreatorFx } from "@/lib/commercial/creator-fx";
import type { QuotationItemRow } from "./quotation-detail-types";
const item = { cost_currency: "AED", cost: 20000, revenue: 37231.18, af_pct: 10, af_value: 3723.12, fx_rate_to_egp: 14.88,
  revenue_fx_override: makeCreatorFx("AED", "EGP", 15.5, 1) } as QuotationItemRow;
test("conversion preview keeps original AED cost and uses separate revenue/cost exchange rates", () => {
 const v=quotationConvertMoney(item,"EGP",1);
 assert.equal(v.revenueDisplay,577083.29); assert.equal(v.costDisplay,297600);
 assert.equal(v.revenueRate,15.5); assert.equal(v.costRate,14.88);
 assert.equal(v.revenueRateSource,"Custom rate"); assert.equal(v.costRateSource,"System rate");
 assert.equal(v.totalDisplay,634791.62);
 assert.equal(v.agencyFeesDisplay,57708.33, "Fees must match the quotation rather than reconvert the rounded AED fee");
});
test("conversion supports other display currencies and same-currency amounts",()=>{
 const usd=quotationConvertMoney(item,"USD",50);
 assert.equal(usd.revenueDisplay,11541.67); assert.equal(usd.costDisplay,5952);
 const aed=quotationConvertMoney(item,"AED",14.88);
 assert.equal(aed.revenueDisplay,37231.18); assert.equal(aed.costDisplay,20000);
});
test("missing exchange rates are explicit errors rather than fabricated equivalents",()=>{
 assert.throws(()=>quotationConvertMoney({...item,revenue_fx_override:null,fx_rate_to_egp:0},"EGP",1),/Missing FX/);
});
test("preview matches quotation direct system rates while retaining custom revenue rate",()=>{
 const v=quotationConvertMoney(item,"EGP",1,{AED:14.1593,EGP:1});
 assert.equal(v.costDisplay,283186); assert.equal(v.revenueDisplay,577083.29);
 assert.equal(v.totalDisplay,634791.62);
});
