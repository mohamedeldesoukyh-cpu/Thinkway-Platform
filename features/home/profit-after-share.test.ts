import test from 'node:test';
import assert from 'node:assert/strict';
import {homeProfitAfterShare} from './profit-after-share';
import {emptyFinancialMetrics} from '@/lib/analytics/metrics/financial';
const metrics={...emptyFinancialMetrics(),revenue:1000,cost:600,gp:400,actual_revenue:400,actual_cost:200,accrued_revenue:600,accrued_cost:400,bih_revenue:1000,bih_cost:700};
test('Home allocates percentage RS across Actual, ACC and BIH without inflating recognized cost',()=>{
 const p=homeProfitAfterShare(metrics,{revenue_share:{mode:'percent',value:10,currency:'EGP'}},new Map([['EGP',1]]));
 assert.equal(p.gp,300);assert.equal(p.margin,30);assert.equal(p.revenueShare,100);
 assert.equal(p.buckets.actual.gp,160);assert.equal(p.buckets.accrued.gp,140);assert.equal(p.buckets.bih.gp,200);
 assert.equal(p.buckets.actual.cost+p.buckets.accrued.cost,600);
});
test('fixed foreign currency RS is allocated proportionally and zero revenue is safe',()=>{
 const p=homeProfitAfterShare(metrics,{revenue_share:{mode:'amount',value:10,currency:'USD'}},new Map([['EGP',1],['USD',50]]));
 assert.equal(p.gp,150);assert.equal(p.margin,15);assert.equal(p.buckets.bih.revenue_share,250);
 const zero=homeProfitAfterShare(emptyFinancialMetrics(),null,new Map([['EGP',1]]));assert.equal(zero.margin,0);
 const negative=homeProfitAfterShare({...metrics,gp:50},{revenue_share:{mode:'percent',value:10,currency:'EGP'}},new Map([['EGP',1]]));assert.equal(negative.margin,-5);
});
