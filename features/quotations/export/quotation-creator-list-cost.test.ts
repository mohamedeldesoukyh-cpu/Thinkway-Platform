import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQuotationDocument } from './quotation-document';
import { buildQuotationHtml } from './quotation-html';
import { creatorCostCards } from './quotation-creator-list-cost';
import { resolveShortlistTemplate, SHORTLIST_TEMPLATE_OPTIONS } from '@/features/discovery/shortlists/export/shortlist-template';
import type { QuotationDetail, QuotationItemRow } from '../types';
function mockItem(overrides: Partial<QuotationItemRow> = {}): QuotationItemRow {
  return {
    id: "item-1",
    influencer_id: null,
    profile_id: null,
    unified_id: null,
    source_shortlist_item_id: null,
    creator_name: "Creator A",
    platform: "instagram",
    handle: "@creator",
    followers: 10000,
    engagement_rate: 3,
    country_code: "EG",
    profile_image_url: null,
    profile_url: null,
    deliverables: [],
    option_number: 1,
    service_description: null,
    commercial_input_mode: "cost_gp_pct",
    cost: 1000,
    cost_currency: "EGP",
    revenue: 1333.33,
    gp_pct: 25,
    gp_value: 333.33,
    fx_rate_to_egp: 1,
    cost_egp: 1000,
    revenue_egp: 1333.33,
    gp_value_egp: 333.33,
    af_pct: 10,
    af_value: 133.33,
    af_value_egp: 133.33,
    sort_order: 0,
    ...overrides,
  };
}

function mockDetail(overrides: Partial<QuotationDetail> = {}): QuotationDetail {
  const item = mockItem();
  return {
    id: "q-1",
    serial_number: "QT-2026-0001",
    name: "Test Quotation",
    status: "draft",
    shortlist_id: null,
    shortlist_serial: null,
    client_id: "c-1",
    client_name: "Acme Corp",
    group_name: null,
    agency_or_direct: null,
    agency_name: null,
    is_temporary_client: false,
    is_temporary_brand: false,
    temporary_client_name: null,
    temporary_brand_name: null,
    brand_id: "b-1",
    brand_name: "Acme Brand",
    campaign_header_id: null,
    campaign_name: null,
    campaign_document_number: null,
    campaign_object_id: null,
    source_campaign_object_version: null,
    parent_quotation_id: null,
    version_number: 1,
    revision_notes: null,
    sync_enabled: true,
    version_chain: [],
    owner_id: null,
    owner_name: "Alex",
    approved_by: null,
    approved_at: null,
    currency: "EGP",
    total_cost_egp: 1000,
    total_revenue_egp: 1333.33,
    total_gp_value_egp: 333.33,
    total_gp_pct: 25,
    total_af_egp: 133.33,
    total_agency_margin_egp: 466.66,
    gp_target_pct: 25,
    notes: null,
    terms: null,
    prepared_by_name: "Alex",
    reviewed_by_name: null,
    client_signature_name: null,
    client_signed_at: null,
    client_onboarding_status: null,
    issue_date: "2026-06-01",
    validity_date: "2026-06-16",
    version: "v1.0",
    department: "Influencer Marketing",
    change_summary: null,
    shared_with_client: false,
    client_visible: false,
    is_archived: false,
    is_expired: false,
    valid_days_remaining: 10,
    created_at: "2026-06-01T00:00:00Z",
    updated_at: "2026-06-01T00:00:00Z",
    items: [item],
    revisions: [],
    canManage: true,
    audience_size: 10000,
    estimated_reach: 10000,
    estimated_engagement_rate: 3,
    ...overrides,
  };
}


test('internal report uses saved service costs, excludes client revenue and respects selection', () => {
 const detail=mockDetail({items:[mockItem({id:'one',cost:8123,cost_egp:8123,revenue:15432,revenue_egp:15432,service_description:'Reel <agreed>'}),mockItem({id:'two',creator_name:'Excluded creator',cost:9876})]});
 const doc=buildQuotationDocument(detail,{template:'creator-list-cost',audience:'internal',itemIds:['one']});
 const html=buildQuotationHtml(doc);
 assert.match(html,/8,123/);assert.match(html,/Reel &lt;agreed&gt;/);assert.match(html,/INTERNAL USE ONLY/);
 assert.ok(!html.includes('15,432'));assert.ok(!html.includes('Excluded creator'));assert.ok(!html.includes('9,876'));
});
test('client documents cannot render the internal template; shortlist does not offer it',()=>{
 assert.throws(()=>buildQuotationHtml(buildQuotationDocument(mockDetail(),{template:'creator-list-cost'})),/internal quotation document/);
 const client=buildQuotationDocument(mockDetail({items:[mockItem({cost:8123,cost_egp:8123})]}),{template:'creator-list'});
 assert.equal(client.creatorGroups[0].rows[0].unitCost,undefined);assert.ok(!buildQuotationHtml(client).includes('8,123'));
 assert.equal(resolveShortlistTemplate('creator-list-cost'),'detailed');assert.ok(!SHORTLIST_TEMPLATE_OPTIONS.some(o=>o.id==='creator-list-cost'));
});
test('long deliverables continue without duplicating costs or losing text',()=>{
 const description=Array.from({length:50},(_,i)=>'Deliverable '+i).join('\n');
 const doc=buildQuotationDocument(mockDetail({items:[mockItem({service_description:description,cost:8123,cost_egp:8123})]}),{template:'creator-list-cost',audience:'internal'});
 const cards=creatorCostCards(doc);assert.ok(cards.length>1);assert.ok(cards.slice(1).every(c=>c.continued));
 assert.equal(cards.flatMap(c=>c.services).filter(s=>s.cost.includes('8,123')).length,1);
 const html=buildQuotationHtml(doc);for(let i=0;i<50;i++)assert.ok(html.includes('Deliverable '+i));
 for(const card of cards)assert.ok(card.services.reduce((n,s)=>n+s.lines,0)<=8);
});
test('zero costs and original currencies remain explicit',()=>{
 const doc=buildQuotationDocument(mockDetail({items:[mockItem({cost:0,cost_egp:0,cost_currency:'USD'})]}),{template:'creator-list-cost',audience:'internal'});
 assert.match(creatorCostCards(doc)[0].services[0].cost,/0.*USD/);
});
import { Workbook } from 'exceljs';
import { buildCreatorListCostExcel } from './quotation-creator-list-cost-excel';

test('deliverable platform icons link only to the matching creator profiles',()=>{
 const doc=buildQuotationDocument(mockDetail(),{template:'creator-list-cost',audience:'internal'});
 doc.creatorGroups[0].rows[0].quotedPlatforms=['instagram'];
 doc.creatorGroups[0].rows[0].allPlatforms=false;
 doc.creatorGroups[0].platformMetrics=['instagram','tiktok'].map(platform=>({platform,followers:'100',engagement:'1%',views:'10',avatarUrl:null,profileUrl:`https://www.${platform}.com/test-creator/`}));
 const html=buildQuotationHtml(doc);
 assert.match(html,/href="https:\/\/www.instagram.com\/test-creator\/"/);
 assert.match(html,/class="cost-platforms"/);assert.ok(!html.includes('https://www.tiktok.com/test-creator/'));
});

test('Excel retains numeric costs, currency totals, wrapping, filters and frozen headers',async()=>{
 const detail=mockDetail({items:[mockItem({id:'egp',cost:1200,cost_egp:1200,cost_currency:'EGP',service_description:'One reel\nTwo stories'}),mockItem({id:'usd',cost:75.25,cost_egp:4000,cost_currency:'USD'}),mockItem({id:'zero',cost:0,cost_egp:0,cost_currency:'EGP'})]});
 const doc=buildQuotationDocument(detail,{template:'creator-list-cost',audience:'internal'});
 const book=new Workbook();await book.xlsx.load(await buildCreatorListCostExcel(doc,detail) as never);
 const sheet=book.worksheets[0];let header=0;sheet.eachRow(row=>{if(row.getCell(3).value==='Deliverables')header=row.number;});
 assert.ok(header>0);assert.equal(sheet.getCell(header+1,5).value,1200);assert.equal(sheet.getCell(header+2,5).value,75.25);assert.equal(sheet.getCell(header+3,5).value,0);
 assert.equal(sheet.getCell(header+1,3).alignment.wrapText,true);assert.ok(sheet.getRow(header+1).height!>=68);assert.ok(sheet.autoFilter);assert.equal(sheet.views[0].state,'frozen');assert.equal(sheet.pageSetup.fitToWidth,1);
 assert.deepEqual([sheet.getCell('E7').result,sheet.getCell('E8').result],[1200,75.25]);
 assert.match(sheet.getCell('E7').formula,/^SUMIFS/);
 assert.ok(!JSON.stringify(sheet.model).includes('Client price'));
});

test('legacy service descriptions use the recorded line platform, not every connected account',()=>{
 const doc=buildQuotationDocument(mockDetail(),{template:'creator-list-cost',audience:'internal'});
 doc.creatorGroups[0].rows[0].quotedPlatforms=[];
 doc.creatorGroups[0].rows[0].allPlatforms=false;
 doc.creatorGroups[0].platformMetrics=['instagram','tiktok'].map(platform=>({platform,followers:'100',engagement:'1%',views:'10',avatarUrl:null,profileUrl:`https://www.${platform}.com/legacy-creator/`}));
 const html=buildQuotationHtml(doc);
 assert.match(html,/href="https:\/\/www.instagram.com\/legacy-creator\/"/);
 assert.ok(!html.includes('https://www.tiktok.com/legacy-creator/'));
});

test('internal cost report includes client branding on cover and service pages', () => {
  const doc = buildQuotationDocument(mockDetail(), { audience: 'internal', template: 'creator-list-cost' });
  doc.clientLogo = 'data:image/png;base64,dGVzdA==';
  doc.reportPartnerName = 'Client partner';
  const html = buildQuotationHtml(doc);
  assert.match(html, /class="cover-client-logo"/);
  assert.match(html, /class="report-client-logo"/);
  assert.match(html, /Client partner/);
  assert.match(html, /\.cov \.cov__client h1\{font-size:52px/);
});

test('prepared branding stays visible to the right of the campaign heading', () => {
 const doc = buildQuotationDocument(mockDetail(), {audience:'internal',template:'creator-list-cost'});
 doc.clientLogo = 'data:image/png;base64,dGVzdA==';
 const html = buildQuotationHtml(doc);
 assert.match(html,/\.ph__c>\.report-client-logo\{grid-column:2;grid-row:1 \/ span 2\}/);
 assert.match(html,/\.ph \.report-client-logo\{width:120px;max-width:150px;height:48px;filter:none\}/);
 assert.match(html,/height:420px;filter:drop-shadow/);
});
