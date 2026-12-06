import { cents, decimal } from './journal-model';
import { accountingDocumentText as formatDocumentReferences } from './party-code';
import {accountingDownloadName} from './report-filename';
import {reportAmount} from './report-number';
import {reportingAmount} from './journal-entry-display';
import {formattedReportHtml} from './formatted-report-model';
import { ReportPreviewDialog } from './formatted-report-preview';
// Inherits AccountingConsole's client boundary.
export type PrintVoucher={rates?:Record<string,string|null>;bank?:string;instrumentNumber?:string;maturity?:string;company:string;title:string;number:string;downloadNumber?:string;date:string;activationDate?:string;party?:string;reference:string;base:string;currency:string;amount:string;allocations?:{number:string;amount:string}[];lines:{account:string;description:string;currency:string;foreignDebit:string;foreignCredit:string;debit:string;credit:string}[]};
export function voucherReport(v:PrintVoucher):import('./formatted-report-model').FormattedReport {
 const badges=v.number.match(/\b(?:JV|RV|PV|AL|RR|PR) \d+/g)??[];
 const journalBadge=badges.find(n=>n.startsWith('JV '))??badges[0];
 const currencies=[...new Set(v.lines.map(l=>l.currency))];
 const converted=(line:PrintVoucher['lines'][number],target:string,side:'debit'|'credit')=>{
  const local=line[side],foreign=side==='debit'?line.foreignDebit:line.foreignCredit;
  if(cents(local)===BigInt(0)&&cents(foreign)===BigInt(0))return '0.00';
  if(target===v.base)return decimal(cents(local));
  if(target===line.currency)return decimal(cents(foreign));
  return reportingAmount({account:'',description:'',debit:local,credit:'0',lineCurrency:v.base},target,v.base,v.rates??{});
 };
 const journals=currencies.map(currency=>({numberBadge:journalBadge,orientation:'landscape' as const,heading:'Journal entries · '+currency,
  columns:['Account','Description','Currency','Amount','Debit EGP','Credit EGP','Debit USD','Credit USD'],
  rows:v.lines.filter(l=>l.currency===currency).map(l=>[l.account,formatDocumentReferences(l.description),l.currency,decimal(cents(l.foreignDebit)!==BigInt(0)?cents(l.foreignDebit):cents(l.foreignCredit)),converted(l,'EGP','debit'),converted(l,'EGP','credit'),converted(l,'USD','debit'),converted(l,'USD','credit')])
 }));
 const isJournal=/journal|expense/i.test(v.title);
 const dateLabel=(date:string)=>date.split('-').reverse().join('/');
 const year=v.number.match(/Year (\d{4})/)?.[1]??v.date.slice(0,4);
 const details=[{label:'Financial year',value:year},{label:'Journal date',value:dateLabel(v.date)},...(v.activationDate?[{label:'Activation date',value:dateLabel(v.activationDate)}]:[]),...(v.reference?[{label:'Supporting reference',value:formatDocumentReferences(v.reference),wide:true}]:[]),...(currencies.some(currency=>currency!=='USD')&&v.base!=='USD'?[{label:'USD conversion',value:'System exchange rate dated '+dateLabel(v.date),wide:true}]:[])];
 return {details,fitToWidth:true,signatures:true,title:v.title,downloadName:accountingDownloadName(/journal/i.test(v.title)?'JV':v.title==='Receipt'?'Receipts':v.title==='Payment'?'Payments':v.title,v.downloadNumber??v.number,v.date),company:v.company,caption:[...badges,...details.map(d=>d.label+': '+d.value)].join(' · '),sections:isJournal?journals:[{numberBadge:badges[0],orientation:'portrait',heading:v.title+' · '+reportAmount(v.amount)+' '+v.currency+' · '+(v.party??'')+(v.bank?' · Bank: '+v.bank:'')+(v.instrumentNumber?' · Chq/TRF: '+v.instrumentNumber:'')+(v.maturity?' · Maturity: '+v.maturity:''),columns:['Invoice / advance','Amount ('+v.currency+')'],rows:[...(v.allocations?.map(a=>[a.number,a.amount])??[['Voucher amount',v.amount]])]},...journals]};
}
export function voucherHtml(v:PrintVoucher){return formattedReportHtml(voucherReport(v));}
export function VoucherPreviewDialog({value,onClose}:{value:PrintVoucher|null;onClose:()=>void}){return <ReportPreviewDialog report={value?voucherReport(value):null} onClose={onClose} title="Voucher & journal preview" description="JVs use landscape. Receipt and payment pages use portrait, followed by their linked JV in landscape. Each transaction currency is shown separately."/>;}
