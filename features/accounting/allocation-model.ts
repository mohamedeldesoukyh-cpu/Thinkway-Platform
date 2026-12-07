import { cents,decimal } from './journal-model';
export type Party={id:string;code:string;name:string;legal_name?:string|null;username?:string|null;display_name?:string|null};
export type OpenItem={partyName?:string;campaignName?:string;brandName?:string;description?:string;currentAllocation?:string;id:string;number:string;date:string;journalDate?:string|null;due:string|null;total:string;settled:string;adjustments?:string;outstanding:string;currency:string;account:string;status?:string;supplier_invoice_not_expected?:boolean};
export type Allocation={id:string;amount:string};
export type AllocationMode='media'|'automatic'|'manual';
/** Manual allocations are never overwritten by changes to the voucher total. */
export function allocationForAmount(amount:string,mode:AllocationMode|undefined,items:OpenItem[],selected:string[],current:Allocation[]):Allocation[]{
 if(mode!=='media'&&mode!=='automatic')return current;
 if(!amount||amount==='-'||cents(amount)===BigInt(0))return [];
 const negative=cents(amount)<BigInt(0);
 return automaticAllocation(negative?decimal(-cents(amount)):amount,mode==='media'?items.filter(item=>selected.includes(item.id)):items).map(line=>negative?{...line,amount:decimal(-cents(line.amount))}:line);
}
export type SettlementQuote={currency:string;base:string;rate:string;date:string;amount:string;cash:string;allocated:string;carrying:string;advance:string;advanceBase:string;gain:string;lines:{id:string;number:string;amount:string;base:string}[]};
export type Voucher={journal_id:string;id:string;kind:string;client_id:string|null;vendor_id:string|null;party_code:string;party_name:string;number:string;date:string;currency:string;amount:string|number;control_account:string;advance_account:string;advance_remaining:string;status:string;voucher_number:string;parent_id:string|null;request:{quote:SettlementQuote;value:Record<string,unknown>}};
export function automaticAllocation(amount:string,items:OpenItem[]):Allocation[]{
 let left=cents(amount);if(left<=BigInt(0))throw new Error('Enter a positive voucher amount');
 const sorted=[...items].sort((a,b)=>(a.due??'9999-12-31').localeCompare(b.due??'9999-12-31')||a.date.localeCompare(b.date)||a.number.localeCompare(b.number)||a.id.localeCompare(b.id));
 const result:Allocation[]=[];for(const item of sorted){const open=cents(item.outstanding);if(open<=BigInt(0)||left<=BigInt(0))continue;const use=left<open?left:open;result.push({id:item.id,amount:decimal(use)});left-=use;}return result;
}
export function unallocated(amount:string,lines:Allocation[]):string{return decimal(cents(amount||'0')-lines.reduce((n,l)=>n+cents(l.amount||'0'),BigInt(0)));}
export const accountingToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
