import {FormattedReportPreview} from './formatted-report-preview';
import {accountingDownloadName} from './report-filename';
import {formatDocumentNumberForDisplay} from '@/lib/documents/format-document-number';
import {money} from './journal-model';
import type {OpenItem} from './allocation-model';
import {availableReceiptItems} from './receipt-open-items';

export function UnsettledInvoiceResults({items,title,company,party,currency,date,dateBasis,onStatement,busy}:{items:OpenItem[];title:string;company:string;party:string;currency:string;date:string;dateBasis:string;onStatement:()=>void;busy:boolean}){
 const rows=availableReceiptItems(items),client=title==='Unsettled Receivables';
 const columns=['Invoice',...(client?['Client','Brand','Campaign']:[]),'Date','Due','Currency','Total','CN / DN','Cash settled','Outstanding'];
 const values=(i:OpenItem)=>[formatDocumentNumberForDisplay(i.number),...(client?[i.partyName??party,i.brandName??'—',i.campaignName??'—']:[]),dateBasis==='journal'?i.journalDate??i.date:i.date,i.due??'—',i.currency,money(i.total),money(i.adjustments??'0'),money(i.settled),money(i.outstanding)];
 return <><div className="tw-ac-entry-actions"><FormattedReportPreview label="Preview unsettled invoices" report={{template:'statement',title,downloadName:accountingDownloadName(title,party,date),company,caption:currency+' · Current outstanding balances',sections:[{orientation:'landscape',heading:party||title,columns,rows:rows.map(values)}]}}/><button type="button" className="tw-ac-button" disabled={busy} onClick={onStatement}>{busy?'Preparing statement…':'Preview statement'}</button><small>Statement includes invoice and receipt history for the selected period.</small></div><div className="tw-ac-journal-table-scroll"><table className="tw-ac-journal-table"><thead><tr>{columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{rows.map(i=><tr key={i.id}>{values(i).map((value,index)=><td key={index}>{value}{index===0&&i.description&&<details><summary>Invoice details</summary><p style={{whiteSpace:'pre-wrap',maxWidth:'50ch'}}>{i.description}</p></details>}</td>)}</tr>)}</tbody></table></div>{!rows.length&&<p>No unsettled invoices for these filters.</p>}</>;
}
