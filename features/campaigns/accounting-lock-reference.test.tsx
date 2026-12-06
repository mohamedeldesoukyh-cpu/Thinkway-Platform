import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {AccountingLockReferences} from './components/accounting-lock-references';
import {accountingLockLinks,type AccountingLockReference} from './accounting-lock-reference';
const doc:AccountingLockReference={source_type:'client_invoice',source_id:'invoice-id',number:'INV-2026-00011',journal_id:'journal-id',voucher_number:'JV-2026-000152',company_id:'company-id',year_id:'year-id'};
test('lock references identify the source and exact JV with company and year',()=>{
 const html=renderToStaticMarkup(<AccountingLockReferences documents={[doc]}/>);
 assert.match(html,/Client invoice/);assert.match(html,/INV-26-11/);assert.match(html,/JV-26-152/);
 assert.match(html,/\/billing\/invoices\/invoice-id/);assert.match(html,/journal=journal-id/);assert.match(html,/year=year-id/);
 assert.doesNotMatch(html,/00011|000152/);
});
test('cost links open the exact cost and preserve the fiscal context',()=>{
 const links=accountingLockLinks({...doc,source_type:'internal_cost',number:'IC-2026-000053'});
 assert.equal(links.source,'/accounting?company=company-id&cost=invoice-id&year=year-id#costs');assert.equal(links.number,'IC-26-53');
});
test('unknown source types retain the direct JV without inventing a source URL',()=>{
 assert.equal(accountingLockLinks({...doc,source_type:'vendor_credit_note'}).source,null);
});
