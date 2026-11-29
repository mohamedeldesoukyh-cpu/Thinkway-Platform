import assert from "node:assert/strict";
import { test } from "node:test";
import { quotationConvertMoney, quotationAssignmentMoney } from "./quotation-convert-money";
import { normalizeCommercialLine } from "@/lib/commercial/quotation-engine";
import { unitClientPriceFromDisplay } from "@/lib/quotations/quotation-unit-client-price";
import { buildLineVatPayload } from "@/lib/vat/line-payload";
import { makeCreatorFx } from "@/lib/commercial/creator-fx";
import type { QuotationItemRow } from "./quotation-detail-types";
const item = { cost_currency: "AED", cost: 20000, revenue: 37231.18, af_pct: 10, af_value: 3723.12, fx_rate_to_egp: 14.88,
  revenue_fx_override: makeCreatorFx("AED", "EGP", 15.5, 1) } as QuotationItemRow;

for (const price of [554000, 554000.01, 12345.67]) test(`saved EGP ${price} survives native storage and campaign billing`, () => {
 const override=makeCreatorFx("AED","EGP",14.88,1);
 const native=unitClientPriceFromDisplay(price,1,{from:"AED",to:"EGP",sourceRateToEgp:14.88,targetRateToEgp:1,override});
 const saved=normalizeCommercialLine({mode:"cost_revenue",cost:20000,costCurrency:"AED",revenue:native,afPct:10,fxRateToEgp:14.88},{preserveRevenuePrecision:true});
 const persisted={...item,revenue:Number(saved.revenue.toFixed(12)),revenue_fx_override:override};
 assert.equal(quotationConvertMoney(persisted,"EGP",1).revenueDisplay,price);
 const assignment=quotationAssignmentMoney(persisted,"EGP",1);
 assert.equal(assignment.revenue,price);
 assert.equal(assignment.cost_received,20000);
 assert.equal(assignment.cost_received_currency,"AED");
 assert.equal(assignment.cost,297600);
 const billing=buildLineVatPayload({...assignment,agency_fee_percent:10,revenue_vat_percent:0,revenue_vat_exempt:true,cost_vat_percent:0,cost_vat_exempt:true});
 assert.equal(billing.revenue_before_vat,price);
 assert.equal(billing.agency_fee_amount,Math.round(price*10)/100);
 assert.equal(billing.revenue_after_vat,Math.round((price+billing.agency_fee_amount)*100)/100);
});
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
