import {formatDocumentReferences} from '@/lib/documents/format-document-number';
import type {StatementRow} from './statement-model';

export type StatementDescriptionOptions={showCreator?:boolean;showCampaign?:boolean};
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
 return [narration,options.showCreator&&creator,options.showCampaign&&[campaign,assignment].filter(Boolean).join(' / ')].filter(Boolean).map(v=>formatDocumentReferences(String(v))).join(' / ');
}
