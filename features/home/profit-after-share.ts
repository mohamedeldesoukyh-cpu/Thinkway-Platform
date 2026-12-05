import {allocateRevenueShare,readRevenueShare,revenueShareAmount} from '@/lib/campaigns/revenue-share';
import {roundMoney} from '@/lib/analytics/aggregations/round';
import type {FinancialMetrics} from '@/lib/analytics/types/metrics';
export function homeProfitAfterShare(metrics:FinancialMetrics,metadata:Record<string,unknown>|null|undefined,rates:ReadonlyMap<string,number>){
 const keys=['actual','accrued','bih'] as const;
 const revenues=keys.map(key=>metrics[`${key}_revenue`]??0);
 const fullRevenue=revenues.reduce((a,b)=>a+b,0);
 const shares=allocateRevenueShare(revenueShareAmount(readRevenueShare(metadata),fullRevenue,'EGP',rates),fullRevenue,revenues);
 const buckets=Object.fromEntries(keys.map((key,i)=>[key,{revenue:revenues[i],cost:metrics[`${key}_cost`]??0,revenue_share:shares[i],gp:roundMoney(revenues[i]-(metrics[`${key}_cost`]??0)-shares[i])}])) as Record<typeof keys[number],{revenue:number;cost:number;revenue_share:number;gp:number}>;
 const revenueShare=roundMoney(shares[0]+shares[1]);
 const gp=roundMoney(metrics.gp-revenueShare);
 return {buckets,revenueShare,gp,margin:metrics.revenue>0?gp/metrics.revenue*100:0};
}
