import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {CostInvoiceGroups,groupCostInvoices,campaignCostTotals,campaignStatusCounts,costCampaignKey,filterCostsByCampaignStatus,normalizeCostName,type GroupedCost} from './cost-invoice-groups';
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

test('header status counts separate expected and waived invoices and follow updates',()=>{
 const rows=[row,{...row,id:'2',supplier_invoice_not_expected:true},{...row,id:'3',status:'supplier',supplier_invoice_not_expected:true},{...row,id:'4',status:'reversed'}];
 assert.deepEqual(campaignStatusCounts(rows),[{status:'draft',count:0},{status:'internal',count:1},{status:'supplier',count:1},{status:'no_invoice',count:1},{status:'reversed',count:1}]);
 const summary=renderToStaticMarkup(<CostInvoiceGroups rows={rows} onReview={()=>{}}/>).split('</summary>')[0];
 assert.match(summary,/Posted - supplier invoice not expected: 1/);assert.match(summary,/Posted - supplier invoice pending: 1/);
 assert.equal(campaignStatusCounts(rows.map(r=>r.id==='2'?{...r,supplier_invoice_not_expected:false}:r)).find(s=>s.status==='internal')?.count,2);
});

test('status filters show only matching campaign lines, preserve counts and restore all',()=>{
 const rows=[row,{...row,id:'2',number:'IC-2026-000039',supplier_invoice_not_expected:true},{...row,id:'3',campaign_id:'other'}];
 const filters={[costCampaignKey(row)]:'no_invoice'};
 assert.deepEqual(filterCostsByCampaignStatus(rows,filters).map(r=>r.id),['2','3']);
 assert.equal(filterCostsByCampaignStatus(rows,{[costCampaignKey(row)]:''}).length,3);
 const html=renderToStaticMarkup(<CostInvoiceGroups rows={rows.slice(0,2)} statusFilters={filters} onStatusFilter={()=>{}} onReview={()=>{}} selection={{ids:new Set(),disabled:false,toggle:()=>{}}}/>);
 assert.match(html,/All costs: 2/);assert.match(html,/aria-pressed="true" aria-label="Posted - supplier invoice not expected: 1"/);
 const body=html.split('<tbody>')[1];assert.match(body,/IC-26-39/);assert.doesNotMatch(body,/IC-26-38/);
});
