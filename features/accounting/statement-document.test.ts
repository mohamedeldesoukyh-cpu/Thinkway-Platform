import test from 'node:test';
import assert from 'node:assert/strict';
import {statementDocument,statementDocumentHtml,statementType,statementTrx} from './statement-document';
import type {Statement,StatementRow} from './statement-model';
const row=(v:Partial<StatementRow>):StatementRow=>({id:'a',line:1,account:'121001',name:'Receivables',auxiliary:'Client <one>',date:'2026-11-01',number:'JV-2026-000001',reference:'Reference',description:'حملة إعلانية & details',party:'C1',currency:'USD',report_currency:'EGP',debit:'100',credit:'0',foreign_debit:'2',foreign_credit:'0',balance:'100',...v});
export const fixture:Statement={currency:'EGP',count:3,accounts:[{account:'121001',name:'Receivables',currency:'EGP',opening:'10',debit:'100',credit:'20',closing:'90'},{account:'122001',name:'Other receivables',currency:'EGP',opening:'5',debit:'7',credit:'0',closing:'12'}],rows:[row({transaction_type:'invoice',document_number:'SI-001'}),row({id:'c',account:'122001',name:'Other receivables',date:'2026-11-03',debit:'7',balance:'12'}),row({id:'b',date:'2026-11-02',transaction_type:'receipt',document_number:'RC-001',debit:'0',credit:'20',foreign_debit:'0',foreign_credit:'0.4',balance:'90'})]};
const options={title:'Statement of Account',company:'Thinkway',from:'2026-01-01',to:'2026-11-24',dateBasis:'Journal date',party:'Client <one>',kind:'client',consolidate:false,details:true};
test('statement headers omit client codes, compact account codes, and preserve source identifiers',()=>{
 const source:Statement={...fixture,party:{code:'CLT-000001'},accounts:[{...fixture.accounts[0],account:'00121001'}],auxiliaries:[{account:'00121001',currency:'EGP',id:'client',code:'CLT-000001',name:'CLT-000001 · Studio 001',opening:'0',debit:'0',credit:'0',closing:'0'}]};
 const before=JSON.stringify(source);
 const report=statementDocument(source,{...options,party:'',splitSubaccounts:true});
 assert.equal(report.sections[0].heading,'121001 · Receivables / Studio 001');
 const html=statementDocumentHtml(report);
 assert.doesNotMatch(html,/CLT-000001|JV Journal · PY Payment|class="account-ref"/);
 assert.doesNotMatch(html.match(/<footer[\s\S]*?<\/footer>/)?.[0]??'',/EGP|Receivables|Studio 001/);
 assert.equal(JSON.stringify(source),before);
 const bank=statementDocument({...source,auxiliaries:[{...source.auxiliaries![0],code:'0002',name:'0002 · Bank 001'}]},{...options,party:'',splitSubaccounts:true});
 assert.equal(bank.sections[0].heading,'121001 · Receivables / 2 · Bank 001');
});
test('receipt document references display Rev without changing JV or stored numbers',()=>{
 const receipt=row({transaction_type:'receipt',document_number:'PAY-000001',number:'JV-2026-000125'});
 const report=statementDocument({...fixture,rows:[receipt]},options);
 assert.equal(report.sections[0].rows[0][1],'Rev-1\nJV-26-125');
 assert.equal(receipt.document_number,'PAY-000001');
 assert.equal(receipt.number,'JV-2026-000125');
 const payment=statementDocument({...fixture,rows:[{...receipt,transaction_type:'payment'}]},options);
 assert.equal(payment.sections[0].rows[0][1],'PAY-1\nJV-26-125');
 const journal=statementDocument({...fixture,rows:[{...receipt,document_number:undefined}]},options);
 assert.equal(journal.sections[0].rows[0][1],'JV-26-125');
});
test('all statement sections use portrait, retain source and JV references, and escape content',()=>{
 const report=statementDocument(fixture,options);assert.equal(report.sections.length,2);assert.ok(report.sections.every(s=>s.orientation==='portrait'));
 assert.match(report.sections[0].rows[0][1],/SI-1\nJV-26-1/);assert.equal(report.sections[0].rows[1][2],'Rev');
 const html=statementDocumentHtml(report);assert.match(html,/size:A4 portrait/);assert.match(html,/Client &lt;one&gt;/);assert.match(html,/حملة إعلانية &amp; details/);assert.doesNotMatch(html,/>TRX<|TRX shows/);assert.match(html,/data-statement-ready/);
});
test('consolidated running balance follows chronological entries across accounts exactly',()=>{
 const report=statementDocument(fixture,{...options,consolidate:true});assert.deepEqual(report.sections[0].rows.map(r=>r.at(-1)),['115.00','95.00','102.00']);assert.equal(report.sections[0].statement?.closing,'102.00');
});
test('transaction labels do not relabel journal numbers; foreign amounts are not invented',()=>{
 assert.equal(statementType(row({transaction_type:'payment',reversed:true})),'PY · Reversal');
 assert.equal(statementType(row({transaction_type:'journal'})),'JV');
 assert.match(statementTrx(row({})),/USD\n2.00 Dr/);
 assert.equal(statementTrx(row({foreign_debit:null,foreign_credit:null})),'USD · Amount unavailable');
});
test('summary statements use the same portrait template and keep currencies separate',()=>{
 const s={...fixture,accounts:[...fixture.accounts,{...fixture.accounts[0],currency:'USD',opening:'0',debit:'2',credit:'0',closing:'2'}]};
 const report=statementDocument(s,{...options,details:false});assert.equal(report.sections.length,3);assert.ok(report.sections.every(s=>s.orientation==='portrait'));assert.equal(report.sections[2].statement?.currency,'USD');
});

test('main account separates subaccounts by identity, opening balance and currency',()=>{
 const bank={account:'112001',name:'Banks',currency:'EGP',opening:'300',debit:'70',credit:'10',closing:'360'};
 const s:Statement={currency:'EGP',count:3,accounts:[bank,{...bank,currency:'USD',opening:'5',debit:'0',credit:'0',closing:'5'}],auxiliaries:[
  {...bank,id:'bank-a',code:'1',name:'1 · Bank A',opening:'100',debit:'50',credit:'0',closing:'150'},
  {...bank,id:'bank-b',code:'2',name:'2 · Bank B',opening:'200',debit:'20',credit:'10',closing:'210'},
  {...bank,id:'bank-a',code:'1',name:'1 · Bank A',currency:'USD',opening:'5',debit:'0',credit:'0',closing:'5'}
 ],rows:[row({account:'112001',subaccount_id:'bank-b',debit:'20',credit:'0'}),row({account:'112001',subaccount_id:'bank-a',id:'b',debit:'50',credit:'0'}),row({account:'112001',subaccount_id:'bank-b',id:'c',debit:'0',credit:'10'})]};
 const report=statementDocument(s,{...options,kind:'all',party:'',splitSubaccounts:true});
 assert.equal(report.sections.length,3);
 assert.match(report.sections[0].heading,/112001 · Banks \/ 1 · Bank A/);
 assert.deepEqual(report.sections[0].rows.map(r=>r.at(-1)),['150.00']);
 assert.deepEqual(report.sections[1].rows.map(r=>r.at(-1)),['220.00','210.00']);
 assert.equal(report.sections[2].rows.length,0);
 assert.equal(report.sections[2].statement?.opening,'5.00');
 assert.equal(report.sections[2].statement?.currency,'USD');
 const html=statementDocumentHtml(report);
 assert.equal((html.match(/class="account-ref"/g)||[]).length,0);

 assert.equal(statementDocument(s,{...options,splitSubaccounts:false}).sections.length,2);
});

test('statement displays compact source and JV numbers without internal payment identifiers',()=>{
 const s={...fixture,rows:[row({document_number:'PV-2026-000006',number:'JV-2026-000023',reference:'payment/0d83bd8d-b2bb-2280-0234-f9590529e84b'})]};
 const report=statementDocument(s,options);
 assert.equal(report.sections[0].rows[0][1],'PV-26-6\nJV-26-23');
 assert.doesNotMatch(statementDocumentHtml(report),/payment\/|0d83bd8d/);
 assert.equal(s.rows[0].number,'JV-2026-000023');
});

test('activity description contains only the transaction memo, without repeated account or subaccount labels',()=>{
 const memo='AAIB USD / Personal funds cash deposit / Mohamed El Desouky';
 const s={...fixture,rows:[row({name:'Banks',account:'121001',auxiliary:'3 · Arab African International Bank / USD / 010101',campaign:'Campaign label',description:memo})]};
 const report=statementDocument(s,options);
 assert.equal(report.sections[0].rows[0][3],'Personal funds cash deposit / Mohamed El Desouky');
 assert.equal(report.sections[0].columns[3],'Description');
});

test('statement preview and export model omit TRX and retain aligned amount columns',()=>{
 const report=statementDocument(fixture,options);
 assert.deepEqual(report.sections[0].columns,['Date','Document / JV','Type','Description','Debit','Credit','Balance']);
 assert.ok(report.sections.every(s=>s.rows.every(r=>r.length===s.columns.length)));
 assert.equal(report.sections[0].rows[0][4],'100');
});
