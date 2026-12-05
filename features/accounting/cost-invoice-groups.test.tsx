import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {CostInvoiceGroups,groupCostInvoices,campaignCostTotals,normalizeCostName,type GroupedCost} from './cost-invoice-groups';
const row:GroupedCost={id:'1',number:'IC-2026-000038',supplier_number:null,vendor_code:'10',vendor_name:'Creator',document_date:'2026-12-05',net:100,tax:0,currency:'EGP',status:'internal',client_id:'client1',client_name:'Client',campaign_id:'campaign1',campaign_name:'Campaign',campaign_number:'TW-2026-0008'};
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
 assert.match(html,/Camp#26-8/);assert.match(html,/<h3[^>]*>Client<small/);assert.match(html,/2 cost documents/);
 assert.match(html,/href="\/campaigns\/campaign1"/);assert.equal(html.match(/Review cost invoice/g)?.length,2);
});

test('campaign totals include tax, separate currencies and exclude reversed costs',()=>{
 assert.deepEqual(campaignCostTotals([row,{...row,id:'2',net:100.25,tax:14.04},{...row,id:'3',currency:'USD',net:50},{...row,id:'4',status:'reversed',net:900}]),[{currency:'EGP',total:214.29},{currency:'USD',total:50}]);
});
test('short display numbers preserve source references and campaigns start collapsed',()=>{
 const html=renderToStaticMarkup(<CostInvoiceGroups rows={[row]} onReview={()=>{}}/>);
 assert.match(html,/IC-26-38/);assert.doesNotMatch(html,/IC-2026-000038/);
 assert.match(html,/TOTAL COST/);assert.match(html,/EGP 100.00/);
 assert.doesNotMatch(html,/<details[^>]* open/);assert.doesNotMatch(html,/Paid amount|Remaining balance/);
 assert.equal(row.number,'IC-2026-000038');
});

test('client codes appear on headings and rows without altering saved names',()=>{
 const source={...row,client_name:'  WPP &amp;  Partners  ',client_code:'CLI-000012'};
 const html=renderToStaticMarkup(<CostInvoiceGroups rows={[source]} onReview={()=>{}}/>);
 assert.equal(normalizeCostName(source.client_name),'WPP & Partners');
 assert.equal(html.match(/Client code: 12/g)?.length,2);
 assert.match(html,/WPP &amp; Partners/);assert.equal(source.client_name,'  WPP &amp;  Partners  ');
});
