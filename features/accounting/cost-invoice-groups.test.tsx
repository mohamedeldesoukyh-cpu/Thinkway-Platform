import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {CostInvoiceGroups,groupCostInvoices,type GroupedCost} from './cost-invoice-groups';
const row:GroupedCost={id:'1',number:'IC-2026-1',supplier_number:null,vendor_code:'10',vendor_name:'Creator',document_date:'2026-12-05',net:100,tax:0,currency:'EGP',status:'internal',client_id:'client1',client_name:'Client',campaign_id:'campaign1',campaign_name:'Campaign',campaign_number:'TW-2026-0008'};
test('group by identity, retain all invoices and isolate unlinked costs',()=>{
 const rows=[row,{...row,id:'2'},{...row,id:'3',campaign_id:'campaign2'},{...row,id:'4',client_id:'client2'},{...row,id:'5',client_id:null,client_name:null,campaign_id:null,campaign_name:null}];
 const groups=groupCostInvoices(rows);
 assert.equal(groups.length,3);assert.equal(groups[0].campaigns.size,2);
 assert.deepEqual(groups[0].campaigns.get('campaign1')?.rows.map(r=>r.id),['1','2']);
 assert.equal(groups[2].name,'No linked client');
 assert.equal(groups.flatMap(c=>[...c.campaigns.values()].flatMap(g=>g.rows)).length,5);
});
test('render campaign number, client, campaign navigation and review for every invoice',()=>{
 const html=renderToStaticMarkup(<CostInvoiceGroups rows={[row,{...row,id:'2'}]} onReview={()=>{}}/>);
 assert.match(html,/Camp#26-8/);assert.match(html,/<h3>Client<\/h3>/);assert.match(html,/2 cost documents/);
 assert.match(html,/href="\/campaigns\/campaign1"/);assert.equal(html.match(/Review cost invoice/g)?.length,2);
});
