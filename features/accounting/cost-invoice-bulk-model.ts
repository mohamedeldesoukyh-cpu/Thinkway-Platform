import {costDisplayStatus} from './cost-invoice-documentation';
import {formatDocumentNumberForDisplay} from '@/lib/documents/format-document-number';
import {partyCode} from './party-code';
import {csvEscapeRow} from '@/lib/security/csv-formula';
import {normalizeCostName,costStatusLabel,type GroupedCost} from './cost-invoice-groups';

export type BulkCost=GroupedCost & {version:number;description:string;supporting_reference:string};
export type CostFx={rate:string;base:string;net:string;tax:string;total:string};
export type ReviewedCost={row:BulkCost;fx:CostFx};
export function expectationTargets(rows:BulkCost[],notExpected:boolean){
 return rows.filter(row=>row.status==='internal'&&!row.supplier_number&&!!row.supplier_invoice_not_expected!==notExpected);
}
export async function updateCostExpectations(company:string,rows:BulkCost[],notExpected:boolean,reason:string,write:(operation:string,value:unknown)=>Promise<unknown>){
 if(reason.trim().length<3||reason.trim().length>500)throw new Error('Enter a reason between 3 and 500 characters');
 const targets=expectationTargets(rows,notExpected),updated:string[]=[],failures:{id:string;message:string}[]=[];
 for(const row of targets){
  try{await write('cost-invoice-expectation',{company,id:row.id,version:row.version,notExpected,reason:reason.trim()});updated.push(row.id);}
  catch(e){failures.push({id:row.id,message:e instanceof Error?e.message:'Could not update invoice follow-up'});}
 }
 return {updated,failures,skipped:rows.length-targets.length};
}
export function costInvoiceCsv(rows:GroupedCost[]){
 return '\uFEFF'+[
  csvEscapeRow(['Client','Client code','Campaign number','Campaign','Cost document','Supplier invoice','Vendor','Date','Currency','Net','VAT','Total cost','Status']),
  ...rows.map(r=>csvEscapeRow([normalizeCostName(r.client_name??''),r.client_code?partyCode(r.client_code):'',formatDocumentNumberForDisplay(r.campaign_number??''),r.campaign_name,formatDocumentNumberForDisplay(r.number??'Draft'),r.supplier_number,normalizeCostName(r.vendor_name),r.document_date,r.currency,Number(r.net),Number(r.tax),Math.round((Number(r.net)+Number(r.tax))*100)/100,costStatusLabel(costDisplayStatus(r))]))
 ].join('\r\n');
}
export async function postReviewedCosts(company:string,items:ReviewedCost[],write:(operation:string,value:unknown)=>Promise<unknown>){
 const posted:string[]=[],failures:{id:string;message:string}[]=[];
 for(const {row,fx} of items){
  if(row.status!=='draft'){failures.push({id:row.id,message:'Only saved drafts can be approved.'});continue;}
  try{await write('cost-post',{company,id:row.id,version:row.version,rate:fx.rate});posted.push(row.id);}
  catch(e){failures.push({id:row.id,message:e instanceof Error?e.message:'Posting failed. Refresh and check the invoice before retrying.'});}
 }
 return {posted,failures};
}
