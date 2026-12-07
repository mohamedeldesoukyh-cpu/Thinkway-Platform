import {accountingDocumentText as formatDocumentReferences} from './party-code';
import type {StatementRow} from './statement-model';

export type StatementDescriptionOptions={showCreator?:boolean;showCampaign?:boolean};
// Strip standalone bank metadata, not sentences that merely mention a bank.
function withoutBankDetails(narration:string,r:StatementRow){
 const bankNames=['Arab African International Bank','AAIB'];
 const auxiliary=(r.auxiliary??'').replace(/^\d+\s*·\s*/,'').split(/\s*\/\s*/)[0];
 if(/\bbank\b/i.test(auxiliary))bankNames.push(auxiliary);
 const escaped=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const suffix='(?:\\s*[-–]?\\s*(?:savings|current|account|a\\/?c|ending|number|no\\.?|EGP|USD|EUR|GBP|\\d+))*';
 const bank=new RegExp('^(?:'+bankNames.map(escaped).join('|')+')'+suffix+'$','i');
 const parts=narration.split(/\s+\/\s+/);
 let bankContext=false;
 return parts.filter(part=>{
  if(bank.test(part.trim())){bankContext=true;return false;}
  if(bankContext&&/^(?:EGP|USD|EUR|GBP|\d{6,})$/i.test(part.trim()))return false;
  bankContext=false;return true;
 }).join(' / ');
}
export function statementDescription(r:StatementRow,options:StatementDescriptionOptions={}){
 let narration=r.entered_description??r.description;
 let creator=r.creator??'',campaign=r.campaign??'',assignment='';
 // Historical Media imports saved this exact generated envelope as the payment
 // narration. Only unwrap that identified format, never arbitrary user prose.
 const legacy=/^(Payment|Receipt|Receivable) \/ (.+) \/ (.+) \/ (TW-\d{4}-\d+-[A-Z]+|Camp#\d+-\d+-[A-Z]+) \/ Media ([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;
 const match=narration.match(legacy);
 if(match&&['payment','receipt'].includes(r.transaction_type??'')&&r.reference?.endsWith('/'+match[5])){
  creator=creator||match[2];campaign=campaign||match[3];assignment=match[4];narration='';
 }
 return [withoutBankDetails(narration,r),r.settled_invoice_numbers&&`Settles ${r.settled_invoice_numbers}`,options.showCreator&&creator,options.showCampaign&&[campaign,assignment].filter(Boolean).join(' / ')].filter(Boolean).map(v=>formatDocumentReferences(String(v))).join(' / ');
}
