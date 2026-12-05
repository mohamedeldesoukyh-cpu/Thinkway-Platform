import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {costDisplayStatus,supplierInvoiceNote} from './cost-invoice-documentation';
import {CostInvoiceGroups,type GroupedCost} from './cost-invoice-groups';
import {costInvoiceCsv} from './cost-invoice-bulk-model';
test('not expected replaces pending in list, badge and export without changing posting status',()=>{
 const row:GroupedCost={id:'1',number:'IC-2026-0001',supplier_number:null,vendor_code:'1',vendor_name:'Creator',document_date:'2026-12-05',currency:'EGP',net:40000,tax:0,status:'internal',supplier_invoice_not_expected:true};
 assert.equal(costDisplayStatus(row),'no_invoice');
 assert.equal(supplierInvoiceNote(row),'Supplier will not issue an invoice');
 const html=renderToStaticMarkup(<CostInvoiceGroups rows={[row]} onReview={()=>{}}/>);
 assert.match(html,/supplier invoice not expected/);assert.doesNotMatch(html.split("<tbody>")[1],/invoice pending/);
 assert.match(costInvoiceCsv([row]),/supplier invoice not expected/);
 assert.equal(row.status,'internal');
 assert.equal(costDisplayStatus({...row,status:'supplier'}),'supplier');
 assert.equal(costDisplayStatus({...row,supplier_invoice_not_expected:false}),'internal');
});
