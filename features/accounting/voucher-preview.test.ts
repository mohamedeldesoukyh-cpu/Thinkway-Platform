import {test} from 'node:test';
import assert from 'node:assert/strict';
import {voucherReport,type PrintVoucher} from './voucher-preview';
import {formattedReportHtml} from './formatted-report-model';
const voucher:PrintVoucher={company:'Isolated',title:'Journal voucher',number:'1',date:'2026-11-22',reference:'',base:'EGP',currency:'EGP',amount:'100',rates:{USD:'50'},lines:[{account:'111001',description:'Bank',currency:'EGP',foreignDebit:'100',foreignCredit:'0',debit:'100',credit:'0'}]};
test('EGP journal has one EGP debit/credit pair and dated USD equivalents',()=>{
 const page=voucherReport(voucher).sections[0];
 assert.deepEqual(page.columns,['Account','Description','Currency','Amount','Debit EGP','Credit EGP','Debit USD','Credit USD']);
 assert.deepEqual(page.rows[0].slice(-2),['2.00','0.00']);assert.equal(page.orientation,'landscape');
});
test('foreign journal uses its actual currency name and booked local amounts',()=>{
 const page=voucherReport({...voucher,currency:'AED',lines:[{...voucher.lines[0],currency:'AED',debit:'1300'}]}).sections[0];
 assert.deepEqual(page.columns.slice(3),['Amount','Debit EGP','Credit EGP','Debit USD','Credit USD']);
 assert.deepEqual(page.rows[0].slice(3),['100.00','1300.00','0.00','26.00','0.00']);
});
test('missing reporting rate cannot invent a USD equivalent',()=>{
 assert.equal(voucherReport({...voucher,rates:{}}).sections[0].rows[0][6],'Rate required');
});
test('both debit and credit rows show the original amount and preserve original USD values',()=>{
 const debit={...voucher.lines[0],currency:'USD',foreignDebit:'100',debit:'5100'};
 const credit={...debit,foreignDebit:'0',foreignCredit:'100',debit:'0',credit:'5100'};
 const page=voucherReport({...voucher,lines:[debit,credit]}).sections[0];
 assert.deepEqual(page.rows.map(r=>r.slice(2)),[
  ['USD','100.00','5100.00','0.00','100.00','0.00'],
  ['USD','100.00','0.00','5100.00','0.00','100.00'],
 ]);
});
test('payments and refunds retain a portrait document followed by landscape journal',()=>{
 for(const title of ['Receipt','Payment','Receipt refund','Payment refund']){
  const report=voucherReport({...voucher,title,amount:'-100'});
  assert.deepEqual(report.sections.map(p=>p.orientation),['portrait','landscape']);
  assert.ok(report.sections[0].heading.includes('-100.00'));
 }
});
test('receipt and linked JV have distinct framed numbers and only one final sign-off block',()=>{
 const report=voucherReport({...voucher,title:'Receipt',number:'RV 12 · Year 2026 · JV 28 · Year 2026'});
 assert.deepEqual(report.sections.map(s=>s.numberBadge),['RV 12','JV 28']);
 assert.equal(report.fitToWidth,true);
 const html=formattedReportHtml(report);
 assert.equal((html.match(/<b>Entered by<\/b>/g)??[]).length,1);
 assert.equal((html.match(/<b>Approved by<\/b>/g)??[]).length,1);
 assert.ok(html.lastIndexOf('Entered by')>html.lastIndexOf('</table>'));
 assert.ok(html.lastIndexOf('Entered by')<html.lastIndexOf('<footer'));
});
test('journal header separates metadata and does not repeat the document title or number',()=>{
 const report=voucherReport({...voucher,number:'JV 28 · Year 2026',activationDate:'2026-11-23',reference:'Cost / TW-2026-0004-E'});
 assert.equal(report.sections[0].heading,'Journal entries · EGP');
 assert.deepEqual(report.details?.slice(0,3),[{label:'Financial year',value:'2026'},{label:'Journal date',value:'22/11/2026'},{label:'Activation date',value:'23/11/2026'}]);
 const html=formattedReportHtml(report);
 assert.match(html,/<dt>Supporting reference<\/dt><dd>Cost \/ Camp#26-4-E<\/dd>/);
 assert.doesNotMatch(html,/<h2>Journal voucher|JV 28 · Year 2026<\/h2>/);
 assert.equal((html.match(/>JV 28</g)??[]).length,1);
});
