import {statementDescription,type StatementDescriptionOptions} from './statement-description';
import { formatDocumentNumberForDisplay } from '@/lib/documents/format-document-number';
import type { FormattedReport } from './formatted-report-model';
import { statementPages, type Statement, type StatementRow } from './statement-model';
import { cents, decimal, money } from './journal-model';
import { THINKWAY_AGENCY_DEFAULTS as agency } from '@/lib/io/thinkway-agency-defaults';

export type StatementPageInfo = {
 currency:string; from:string; to:string; dateBasis:string; party:string; kind:string;
 address?:string;taxId?:string;code?:string;
 opening:string; debit:string; credit:string; closing:string;
 aging?:{buckets:string[];unapplied:string;normal:string};
};
const types:Record<string,string>={journal:'JV',payment:'PY',receipt:'Rev',invoice:'SI',cost:'PI',expense:'EX',transfer:'TR',opening:'OB',closing:'CL',client_credit_note:'CCN',vendor_credit_note:'SCN',client_debit_note:'CDN',vendor_debit_note:'SDN'};
export const statementType=(r:StatementRow)=>(types[r.transaction_type??'journal']??'JV')+(r.reversed?' · Reversal':'');
export function statementDocumentReference(r:StatementRow){
 const reference=formatDocumentNumberForDisplay(r.document_number??r.number);
 return r.transaction_type==='receipt'?reference.replace(/^(PAY|RV|RC)-(?=\d)/i,'Rev-'):reference;
}
export function statementTrx(r:StatementRow){
 const debit='trx_debit' in r?r.trx_debit??null:r.foreign_debit??(r.currency===r.report_currency?r.debit:null);
 const credit='trx_credit' in r?r.trx_credit??null:r.foreign_credit??(r.currency===r.report_currency?r.credit:null);
 return r.currency+(debit===null||credit===null?' · Amount unavailable':`\n${money(debit)} Dr\n${money(credit)} Cr`);
}
export function statementDocument(s:Statement,options:{title:string;company:string;from:string;to:string;dateBasis:string;party:string;kind:string;consolidate:boolean;details:boolean;splitSubaccounts?:boolean;downloadName?:string}&StatementDescriptionOptions):FormattedReport{
 return {title:options.title,company:options.company,caption:options.from+' — '+options.to,downloadName:options.downloadName,template:'statement',sections:statementPages(s,options.consolidate,options.splitSubaccounts).map(g=>{
  let running=cents(g.totals.opening);
  const rows=[...g.rows].sort((a,b)=>a.date.localeCompare(b.date)||a.number.localeCompare(b.number)||a.id.localeCompare(b.id)||a.line-b.line);
  const aging=g.subaccount?undefined:s.aging?.filter(a=>a.currency===g.currency&&g.accounts.some(b=>b.account===a.account));
  const normals=new Set(aging?.map(a=>a.normal_balance));
  return {orientation:'portrait',heading:g.heading,statement:{currency:g.currency,from:options.from,to:options.to,dateBasis:options.dateBasis,party:options.party,kind:options.kind,address:s.party?.address,taxId:s.party?.taxId,code:s.party?.code,...g.totals,
   ...(aging?.length&&normals.size===1?{aging:{normal:aging[0].normal_balance,buckets:[0,1,2,3,4].map(i=>decimal(aging.reduce((v,a)=>v+cents(a.buckets[i]??'0'),BigInt(0)))),unapplied:decimal(aging.reduce((v,a)=>v+cents(a.unapplied),BigInt(0)))}}:{})},
   columns:options.details?['Date','Document / JV','Type','Description','Debit','Credit','Balance']:['Account','Name','Opening','Debit','Credit','Closing'],
   rows:options.details?rows.map(r=>{running+=cents(r.debit)-cents(r.credit);return [r.date,[...new Set([statementDocumentReference(r),formatDocumentNumberForDisplay(r.number)].filter(Boolean))].join('\n'),statementType(r),statementDescription(r,options),r.debit,r.credit,decimal(running)];}):g.accounts.map(a=>[a.account,a.name,a.opening,a.debit,a.credit,a.closing])};
 })};
}
const esc=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function statementDocumentHtml(report:FormattedReport){
 const groups=report.sections.map(s=>{
  const m=s.statement, currency=m?.currency??'', detailed=s.columns.includes('Date')&&s.columns.includes('Balance'), balanceColumn=s.columns.indexOf('Balance');
  const tile=(label:string,v:string)=>`<div class="tile"><span class="k">${label}</span><b class="num">${esc(money(v))}</b><small>${esc(currency)}</small></div>`;
  const payment=m?.kind==='client'?`<dl class="pay"><dt>Account name</dt><dd>${esc(agency.beneficiary)}</dd><dt>Bank</dt><dd>${esc(agency.bankName)}</dd><dt>IBAN</dt><dd>${esc(agency.iban)}</dd><dt>SWIFT</dt><dd>${esc(agency.swift)}</dd></dl>`:`<p class="note">${m?.kind==='vendor'?'Payments are made to the vendor’s verified bank account on file.':'Quote the account and document reference when contacting the accounts team.'}</p>`;
  const aging=m?.aging?['0–30 days','31–60 days','61–90 days','91–120 days','Over 120 days'].map((label,i)=>`<div class="ag"><span>${label}</span><b class="num">${esc(money(m.aging!.buckets[i]))}</b></div>`).join('')+`<div class="ag"><span>Unapplied ${m.aging.normal==='Credit'?'debit':'credit'}</span><b>${esc(money(m.aging.unapplied))}</b></div><p class="note">Based on ${esc(m.dateBasis.toLowerCase())} as of ${esc(m.to)}. Offsetting entries applied oldest first within each account. This is ledger aging, not invoice allocation aging.</p>`:'<p class="note">No comparable ledger aging for this selection.</p>';
  const numeric=(c:string)=>/^(Opening|Debit|Credit|Balance|Closing|Total|Outstanding|Settled|Cash settled|CN \/ DN|Adjustments)$/.test(c);
  return `<section class="page" data-opening="${esc(m?.opening??'0')}" data-columns="${s.columns.length}" data-ledger="${balanceColumn>=0}"><header class="band"><div class="brand"><img src="/report-assets/statement-brand.png" alt="Thinkway"><span>Ideas. Influence. Impact.</span></div><div class="doc"><h1>${esc(report.title)}</h1><div class="ref"><b>${esc(report.company)}</b> · ${esc(currency)}</div><div class="account-ref">${esc(s.heading)}</div></div></header><div class="body"><div class="intro"><div class="parties"><div class="to"><span class="k">${esc(m?.kind==='client'?'Client':m?.kind==='vendor'?'Vendor':'Account')}</span><h2>${esc(m?.party||s.heading)}</h2>${m?.party?`<p>${esc(s.heading)}</p>`:''}${m?.code?`<p>${esc(m.code)}</p>`:''}${m?.address?`<p>${esc(m.address)}</p>`:''}${m?.taxId?`<p>Tax ID: ${esc(m.taxId)}</p>`:''}</div><dl class="meta"><dt>Statement date</dt><dd>${esc(m?.to??'')}</dd><dt>Period</dt><dd>${esc(m?m.from+' — '+m.to:report.caption)}</dd><dt>Currency</dt><dd>${esc(currency)}</dd><dt>Date basis</dt><dd>${esc(m?.dateBasis??'Journal date')}</dd><dt>Entries</dt><dd>${s.rows.length}</dd></dl></div>${m?`<div class="sum">${tile('Opening balance',m.opening)}${tile('Debits',m.debit)}${tile('Credits',m.credit)}${tile('Closing balance',m.closing)}</div>`:''}</div><div class="sh"><h3>Account activity</h3><span>${esc(currency)} · Debit-positive / credit-negative balances</span></div><table>${detailed?'<colgroup><col style="width:62px"><col style="width:100px"><col style="width:40px"><col><col style="width:78px"><col style="width:78px"><col style="width:88px"></colgroup>':''}<thead><tr>${s.columns.map(c=>`<th class="${numeric(c)?'r':''}">${esc(c)}</th>`).join('')}</tr></thead><tbody>${s.rows.map(row=>`<tr${balanceColumn>=0?` data-balance="${esc(row[balanceColumn])}"`:''}>${row.map((v,i)=>`<td class="${numeric(s.columns[i])?'r num':''}">${numeric(s.columns[i])&&v?esc(money(v)):s.columns[i]==='Type'?`<span class="type ${v.startsWith('PY')||v.startsWith('Rev')?'type--pay':v.includes('CN')?'type--cn':'type--inv'}">${esc(v.split(' · ')[0])}</span>${v.includes('Reversal')?'<br>Reversal':''}`:esc(v).replaceAll('\n','<br>')}</td>`).join('')}</tr>`).join('')||`<tr class="empty"><td colspan="${s.columns.length}">No activity in this period.</td></tr>`}</tbody></table><div class="closing">${m?`<table><colgroup><col><col style="width:78px"><col style="width:78px"><col style="width:88px"></colgroup><tfoot><tr><td>Totals</td><td class="r num">${esc(money(m.debit))}</td><td class="r num">${esc(money(m.credit))}</td><td class="r num">${esc(money(m.closing))}</td></tr></tfoot></table>`:''}<div class="lower"><div class="box"><h3>Aging of balance</h3>${aging}</div><div class="box"><h3>Payment details</h3>${payment}</div></div><p class="terms"><b>Please check this statement against your records.</b> Contact Thinkway accounts quoting the account and document number if anything differs. Entries after the statement date are excluded.</p><p class="note">JV Journal · PY Payment · Rev Receivable / receipt · SI Sales invoice · PI Cost invoice · CCN/SCN Client/Supplier credit note · CDN/SDN Client/Supplier debit note · EX Expense · TR Transfer · OB Opening · CL Closing.</p></div></div><footer class="foot"><span><b>Thinkway Platform</b> · Confidential</span><span>${esc(currency)} · ${esc(m?.party||s.heading)}</span><span class="page-number"></span></footer></section>`;
 }).join('');
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(report.downloadName??report.title)}</title><link rel="stylesheet" href="/report-assets/statement-shared.css"><style>@page{size:A4 portrait;margin:0}tbody td,thead th{padding:8px 4px;font-size:9px;overflow-wrap:anywhere}thead th{font-size:8px;letter-spacing:0;white-space:normal}.num{font-size:9px}.tile b{font-size:16px}.pay dd{overflow-wrap:anywhere}.brand span{letter-spacing:1px}.body{padding-bottom:0}.closing{break-inside:avoid}.note{font-size:9px;line-height:1.5;color:#6c6a82}.foot span:nth-child(2){max-width:55%;overflow-wrap:anywhere}.foot span:last-child{white-space:nowrap}td{unicode-bidi:plaintext;white-space:pre-line}td.num{white-space:nowrap}.account-ref{font-size:10px;margin-top:8px;max-width:460px;overflow-wrap:anywhere}.page{margin-bottom:24px}@media print{.page{margin-bottom:0}}</style></head><body>${groups}<script>
 (async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));
 const fmt=v=>Number(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 for(const original of [...document.querySelectorAll('.page')]){
 let current=original;const closing=original.querySelector('.closing');closing.remove();const rows=[...original.querySelectorAll('tbody tr')].flatMap(row=>{
 const cells=[...row.children];const texts=cells.map(c=>c.innerText);const parts=Math.max(...texts.map(t=>Math.ceil(t.length/400)));
 if(parts<=1)return [row];return Array.from({length:parts},(_,i)=>{const copy=row.cloneNode(true);[...copy.children].forEach((c,j)=>{const text=texts[j];c.textContent=c.classList.contains('num')?(i===parts-1?text:''):text.slice(i*400,(i+1)*400);});if(i<parts-1)delete copy.dataset.balance;return copy;});
 });original.querySelector('tbody').innerHTML='';let balance=original.dataset.opening;
 const fits=()=>current.querySelector('.body').getBoundingClientRect().bottom<=current.querySelector('.foot').getBoundingClientRect().top-18;
 function carry(label){if(original.dataset.ledger!=='true')return;current.querySelector('tbody').innerHTML='<tr class="carry"><td colspan="'+(Number(original.dataset.columns)-1)+'">'+label+'</td><td class="r num">'+fmt(balance)+'</td></tr>';}
 function next(){const p=original.cloneNode(true);p.querySelector('.intro')?.remove();p.querySelector('.closing')?.remove();p.querySelector('.band').classList.add('band--compact');p.querySelector('.sh h3').textContent='Account activity, continued';p.querySelector('tbody').innerHTML='';current.after(p);current=p;carry('Balance brought forward');}
 carry('Opening balance');
 for(const row of rows){current.querySelector('tbody').append(row);if(!fits()){row.remove();next();current.querySelector('tbody').append(row);}if(!fits()){document.documentElement.dataset.statementError='An entry is too long for a portrait page. Export Excel for the full detail.';}balance=row.dataset.balance??balance;}
 current.querySelector('.body').append(closing);if(!fits()){closing.remove();next();current.querySelector('.body').append(closing);}
 }
 const pages=[...document.querySelectorAll('.page')];pages.forEach((p,i)=>p.querySelector('.page-number').textContent='Page '+(i+1)+' of '+pages.length);
 if(document.documentElement.dataset.statementError){const warning=document.createElement('p');warning.textContent=document.documentElement.dataset.statementError;warning.style.cssText='color:#b42338;background:white;padding:16px';document.body.prepend(warning);}
 document.documentElement.setAttribute('data-statement-ready','true');window.dispatchEvent(new Event('statement-ready'));})();</script></body></html>`;
}
