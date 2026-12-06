import assert from 'node:assert/strict';
import {creatorListWholeMoney,creatorListMoney,creatorListViews,creatorListDeliverableChips,buildRedesignedQuotationCreatorList} from './quotation-list-redesign';
import type {QuotationDocument} from './quotation-document';
import {buildQuotationCreatorListHtml,quotationListPdfOptions} from './quotation-creator-list';
import {SHORTLIST_TEMPLATE_OPTIONS,resolveShortlistTemplate} from '@/features/discovery/shortlists/export/shortlist-template';
assert.deepEqual(creatorListMoney('29,732.78 USD / 1,552,500.08 EGP'),{currency:'EGP',amount:'1,552,500.08',original:'29,732.78 USD'});
assert.equal(creatorListViews('783,981'),'784K');
assert.equal(creatorListViews('3,627,477'),'3.6M');
assert.ok(creatorListDeliverableChips('1× IG Reel + 1× Mirrored TT').includes('chip--tt'));
const row={option:'Option 1',serviceDescription:'—',deliverables:'—',clientCost:'0 EGP',totalInvestment:'0 EGP',af:'0 EGP',afPct:'0%',currency:'EGP',quotedPlatforms:['instagram'],tier:'Mid'};
const group={creator:'<Test>',handle:'@test',profileUrl:'javascript:bad()',avatarUrl:null,categories:['Food'],highestPlatformTier:'Mid',highestPlatformFollowers:0,rows:[row],platformMetrics:[]};
const doc={name:'Campaign',clientName:'Client',serial:'QT-test',issueDateLabel:'15 Oct 2026',hideCostAndFees:false,creatorGroups:Array.from({length:17},()=>group)} as unknown as QuotationDocument;
const html=buildRedesignedQuotationCreatorList(doc);
assert.equal((html.match(/Every creator, side by side/g)||[]).length,2,'Overview pages split at 16 creators');
assert.equal((html.match(/<article class="creator-card">/g)||[]).length,17);
assert.ok(html.includes('Rates pending'));
assert.ok(!html.includes('javascript:'));
assert.ok(html.includes('title="Test"'), 'Report name normalization removes decorative symbols before HTML escaping');
assert.ok(!html.includes('>0<small>EGP'));
assert.ok(html.includes('7 / 7'));
assert.ok(html.includes('.page--cov,.page--end{height:var(--page-h);padding:0}'), 'Cover and closing use the same height as content pages');
assert.ok(html.includes('@page{size:1600px 1080px;margin:0}'));
assert.ok(!html.includes('@page short') && !html.includes('page:short'), 'PDF must not switch cover and closing to a shorter paper size');
const many={...doc,creatorGroups:[{...group,rows:[1,2,3].map(n=>({...row,option:`Option ${n}`,serviceDescription:`Unique deliverable ${n}`,clientCost:'100 EGP',totalInvestment:'115 EGP',af:'15 EGP',afPct:'15%',unitCost:'SECRET_INTERNAL_COST'}))}]} as unknown as QuotationDocument;
const more=buildRedesignedQuotationCreatorList(many);
assert.equal((more.match(/<article class="creator-card">/g)||[]).length,2,'Additional offers have continuation cards');
assert.ok(more.includes('Unique deliverable 3'));
assert.ok(!more.includes('SECRET_INTERNAL_COST'));
console.log('quotation-list-redesign tests passed');

{
 const allPlatforms=['instagram','tiktok','youtube','facebook'];
 const report=buildRedesignedQuotationCreatorList({...doc,creatorGroups:[{...group,rows:[{...row,quotedPlatforms:allPlatforms}],platformMetrics:allPlatforms.map((platform,index)=>({platform,followers:`${index+1}M`,engagement:`${index+1}%`,views:'500K'}))}]} as QuotationDocument);
 const overview=report.slice(report.indexOf('<div class="glance"'),report.indexOf('<section class="page page--end"'));
 for(const label of ['Instagram','TikTok','YouTube','Facebook']) assert.ok(overview.includes(`>${label}</span>`),`${label} appears in side-by-side comparison`);
 assert.equal((overview.match(/>Followers<\/span>/g)||[]).length,4);
 assert.ok(overview.includes('repeat(4,'));
 assert.ok(overview.includes('3M') && overview.includes('4M'));
 for (const listView of [false,true]) {
  const output=buildRedesignedQuotationCreatorList({...doc,listView,creatorGroups:[{...group,rows:[{...row,quotedPlatforms:allPlatforms}],platformMetrics:allPlatforms.map(platform=>({platform,followers:'1M',engagement:'2%',views:'500K'}))}]} as QuotationDocument);
  const closing=output.slice(output.indexOf('<section class="page page--end"'));
  for (const label of ['Instagram','TikTok','YouTube','Facebook']) assert.ok(closing.includes(`<b>1</b><span>on ${label}</span>`),`${label} coverage appears in ${listView?'horizontal':'normal'} view`);
  const badges=output.match(/class="pb-stack">([\s\S]*?)<\/span>/)?.[1] ?? '';
  for (const platform of allPlatforms) assert.ok(badges.includes(`alt="${platform}"`),`${platform} badge is included`);
 }
 const selected=buildRedesignedQuotationCreatorList({...doc,creatorGroups:[{...group,rows:[{...row,quotedPlatforms:['youtube','facebook']}],platformMetrics:allPlatforms.map(platform=>({platform,followers:'1M',engagement:'2%',views:'500K'}))}]} as QuotationDocument);
 const selectedOverview=selected.slice(selected.indexOf('<div class="glance"'),selected.indexOf('<section class="page page--end"'));
 const selectedClosing=selected.slice(selected.indexOf('<section class="page page--end"'));
 for (const label of ['Instagram','TikTok']) {
  assert.ok(!selectedOverview.includes(`>${label}</span>`),'Unselected platforms are excluded from comparison');
  assert.ok(!selectedClosing.includes(`on ${label}</span>`),'Unselected platforms are excluded from coverage');
 }
}

// Horizontal rows retain formatted scope, prices and continuation offers without
// exposing internal costs or changing the default six-card layout.
{
 const list = {...many, listView:true, template:'creator-list', creatorGroups:many.creatorGroups.map(g=>({...g,rows:g.rows.map(r=>({...r,formattedServiceDescription:`[b]${r.serviceDescription}[/b]\n2. Next line`}))}))} as QuotationDocument;
 const result=buildRedesignedQuotationCreatorList(list);
 assert.equal((result.match(/class="creator-list-row"/g)||[]).length,2);
 assert.ok(result.includes('<strong>Unique deliverable 3</strong><br>2. Next line'));
 assert.ok(result.includes('115<small>EGP</small>'));
 assert.ok(!result.includes('SECRET_INTERNAL_COST'));
 assert.ok(!buildRedesignedQuotationCreatorList({...list,listView:false}).includes('class="creator-list-row"'));
 const option={...list,summary:{creatorCount:1,grandTotal:'345 EGP'}} as QuotationDocument;
 const proposal=buildRedesignedQuotationCreatorList({...option,proposalOptions:[{recommended:false,document:option}]});
 assert.equal((proposal.match(/class="creator-list-panel creator-list-price"/g)||[]).length,2);
 assert.ok(proposal.includes('Unique deliverable 3'));
 const alternatives=buildRedesignedQuotationCreatorList({...option,proposalOptions:[{recommended:false,document:option},{recommended:false,document:{...option,summary:{...option.summary,grandTotal:'230 EGP'}}}]});
 const totals=alternatives.match(/<aside class="proposal-option-total"[\s\S]*?<\/aside>/g) ?? [];
 assert.equal(totals.length,4,'Each horizontal option page displays its own option total');
 assert.ok(totals[0].includes('Option 1</span> · Total price') && totals[0].includes('345 EGP'));
 assert.ok(totals[2].includes('Option 2</span> · Total price') && totals[2].includes('230 EGP'));
 assert.ok(!totals.some(total=>total.includes('575 EGP')),'Alternative options are never summed');
 const labeled=buildRedesignedQuotationCreatorList({...list,creatorGroups:[{...group,rows:[{...row,option:'Deliverables',serviceDescription:'Deliverables · 1. Film the factory',totalInvestment:'115 EGP'}]}]} as QuotationDocument);
 const scope=labeled.match(/class="creator-list-panel creator-list-scope">([\s\S]*?)<div class="creator-list-panel creator-list-price"/)?.[1] ?? '';
 assert.ok(scope.includes('<h2>Description</h2>'));
 assert.ok(scope.includes('1. Film the factory'));
 assert.ok(!scope.includes('Deliverables ·'));
 assert.ok(!scope.includes('offer-tag'));
 const price=labeled.match(/class="creator-list-panel creator-list-price">([\s\S]*?)<footer>/)?.[1] ?? '';
 assert.ok(price.includes('115<small>EGP</small>'));
 assert.ok(price.includes('Package'));
 const described=buildRedesignedQuotationCreatorList({...list,creatorGroups:[{...group,rows:[{...row,option:'Deliverables',formattedServiceDescription:'Deliverables · [b]Film the factory[/b]\nPublish to the client accounts.',deliverables:'1× IG Reel + 1× TT Video',totalInvestment:'115 EGP'}]}]} as QuotationDocument);
 const describedScope=described.match(/class="creator-list-panel creator-list-scope">([\s\S]*?)<div class="creator-list-panel creator-list-price"/)?.[1] ?? '';
 assert.ok(describedScope.includes('<strong>Film the factory</strong><br>Publish to the client accounts.'));
 assert.ok(describedScope.includes('1× IG Reel'));
 assert.ok(describedScope.includes('1× TT Video'));
 const describedPrice=described.match(/class="creator-list-panel creator-list-price">([\s\S]*?)<footer>/)?.[1] ?? '';
 assert.ok(describedPrice.includes('Package'));
 assert.ok(!describedPrice.includes('1× IG Reel') && !describedPrice.includes('1× TT Video'), 'Price panel does not repeat scope from Description');
 assert.ok(!describedPrice.includes('Film the factory'), 'Price card shows selected deliverables without repeating the full description');
 for (const listView of [false,true]) {
  const selectedTypes='1× IG Reel + 1× TT Video + 1× YT Short + 1× FB Reel';
  const selectedReport=buildRedesignedQuotationCreatorList({...list,listView,creatorGroups:[{...group,rows:[{...row,serviceDescription:'Film the factory and publish 1× IG Reel',deliverables:selectedTypes,totalInvestment:'115 EGP'}]}]} as QuotationDocument);
  for (const selected of selectedTypes.split(' + ')) assert.ok(selectedReport.includes(`>${selected}</span>`),`${selected} remains a separate selected deliverable in ${listView?'horizontal':'normal'} view`);
 }
}

assert.equal(creatorListWholeMoney("749,999.94"), "750,000");
assert.equal(creatorListWholeMoney("112,500.04"), "112,500");
assert.equal(creatorListWholeMoney("25,854.59 USD"), "25,855 USD");

// Additions is a presentation-only variant of the exact same report.
{
 const standard={...many,template:"creator-list"} as QuotationDocument;
 const additions={...many,template:"creator-list-additions"} as QuotationDocument;
 assert.deepEqual(quotationListPdfOptions(additions),quotationListPdfOptions(standard),"PDF dimensions match Creator List");
 const original=buildRedesignedQuotationCreatorList(standard), changed=buildRedesignedQuotationCreatorList(additions);
 assert.ok(changed.includes("Creator List Additions"));
 assert.ok(changed.includes('>Additions</span>'));
 assert.ok(changed.includes('>Option 1</span>'));
 assert.ok(changed.includes('>Option 3</span>'));
 assert.ok(!changed.includes('>Option 2</span>'));
 assert.equal(changed.replace(' class="report--additions"', "").replaceAll("Creator List Additions","Creator List").replaceAll(">Additions<",">Option 2<").replaceAll(">Option 2<",">Opt 2<").replaceAll(">Option 1<",">Opt 1<").replaceAll(">Option 3<",">Opt 3<"), original.replaceAll(">Option 2<",">Opt 2<").replaceAll(">Option 1<",">Opt 1<").replaceAll(">Option 3<",">Opt 3<"), "All layout, content, pricing and fees remain identical except labels and the scoped Additions palette");
 const single={...additions,creatorGroups:[{...group,rows:[{...row,option:"Option 2",serviceDescription:"Option 2 mentioned in description",clientCost:"100 EGP",totalInvestment:"115 EGP",af:"15 EGP"}]}]};
 const singleHtml=buildRedesignedQuotationCreatorList(single);
 assert.ok(singleHtml.includes('>Package</span>'),"Single-option presentation is unchanged");
 assert.ok(singleHtml.includes('Option 2 mentioned in description'),"Deliverable descriptions must not be renamed");
}

assert.ok(!SHORTLIST_TEMPLATE_OPTIONS.some(option => option.id === 'creator-list-additions'), 'Quotation additions must not leak into the separate shortlist export flow');
assert.equal(resolveShortlistTemplate('creator-list-additions'),'detailed');

assert.ok(buildRedesignedQuotationCreatorList({...many, template:"creator-list-additions"}).includes('class="report--additions"'));
assert.ok(!buildRedesignedQuotationCreatorList({...many, template:"creator-list"}).includes('class="report--additions"'));

// Shortlists use the same design and page size without invented commercial offers.
{
 const shortlist = {...doc, source: "shortlist", template: "creator-list", creatorListOrder:["b","a"],
   shortlistCreatorListCost: {amount:12345, currency:"EGP",visible:true},
   creatorGroups: [
    {...group, creator:"Creator Alpha", itemIds:["a"], highestPlatformTier:"Macro", platformMetrics:[{platform:"instagram",followers:"999K",engagement:"2%",views:"50K"}]},
    {...group, creator:"Creator Beta", itemIds:["b"], highestPlatformTier:"Micro", platformMetrics:[]},
   ]} as unknown as QuotationDocument;
 const output=buildRedesignedQuotationCreatorList(shortlist);
 assert.ok(output.includes('class="report--additions report--shortlist"'));
 assert.ok(output.indexOf('title="Creator Beta"') < output.indexOf('title="Creator Alpha"'), "Saved order overrides automatic tier order");
 assert.ok(output.includes('999K'), "Shortlist platform metrics survive without quoted deliverables");
 assert.ok(!output.includes('Rates pending'), "Do not invent quotation prices for shortlists");
 assert.ok(!output.includes('Total average cost · EGP 12,345'));
 assert.ok(output.includes('grid-row:span 4;grid-template-rows:subgrid'));
 const named = {...shortlist,template:'client-list-by-name'} as QuotationDocument;
 assert.ok(buildQuotationCreatorListHtml(named).includes('class="report--additions report--shortlist"'));
 assert.deepEqual(quotationListPdfOptions(named),quotationListPdfOptions(shortlist));
 const multi = {...shortlist,creatorGroups:[{...shortlist.creatorGroups[0],platformMetrics:[{platform:'youtube',followers:'58.1K',engagement:'1.30%',views:'21.7K'},{platform:'facebook',followers:'544.5K',engagement:'1.67%',views:'903.8K'}]}]} as QuotationDocument;
 const metrics = buildQuotationCreatorListHtml(multi);
 assert.ok(!metrics.includes('<span>youtube</span>'));
 assert.ok(!metrics.includes('<span>facebook</span>'));
 assert.ok(metrics.includes('class="aud-e">1.30%'));
 assert.deepEqual(quotationListPdfOptions(shortlist),quotationListPdfOptions({...shortlist,source:"quotation"}));
}

// Recommendation labels are explicit and separate from the creator name.
{
 const recommended = {...doc,source:'shortlist',template:'creator-list',creatorGroups:[{...group,creator:'★ 2 · Creator Alpha'}]} as QuotationDocument;
 for (const template of ['creator-list','client-list-by-name'] as const) {
  const html=buildQuotationCreatorListHtml({...recommended,template});
  assert.ok(html.includes('class="creator-recommendation">★ Recommended · 2</span>'));
  assert.ok(html.includes('title="Creator Alpha">Creator Alpha</h2>'));
  const unstarred=buildQuotationCreatorListHtml({...recommended,template,creatorGroups:[{...group,creator:'Creator Alpha'}]});
  assert.ok(!unstarred.includes('class="creator-recommendation"'));
 }
}

// Shortlist lists use twelve cards; Creator List keeps the original six-card row layout.
{
 const groups = Array.from({length:25},(_,i)=>({...group,creator:'Creator '+i,itemIds:['id-'+i]}));
 const output = buildRedesignedQuotationCreatorList({...doc,source:'shortlist',template:'client-list-by-name',creatorGroups:groups} as QuotationDocument);
 const cardPages = output.split('<section class="page">').slice(1).map(page=>(page.match(/<article class="creator-card">/g)||[]).length).filter(Boolean);
 assert.deepEqual(cardPages,[12,12,1]);
 const original = buildRedesignedQuotationCreatorList({...doc,source:'shortlist',template:'creator-list',creatorGroups:groups} as QuotationDocument);
 assert.deepEqual(original.split('<section class="page">').slice(1).map(page=>(page.match(/<article class="creator-card">/g)||[]).length).filter(Boolean),[12,12,1]);
 assert.equal((original.match(/data-card-count="6"/g)||[]).length,4);
 assert.ok(!original.includes(".portrait{height:190px}"), "Creator List portraits retain their original size");
 const quotation = buildRedesignedQuotationCreatorList({...doc,source:"quotation",template:"creator-list",creatorGroups:groups} as QuotationDocument);
 assert.deepEqual(quotation.split('<section class="page">').slice(1).map(page=>(page.match(/<article class="creator-card">/g)||[]).length).filter(Boolean),[6,6,6,6,1]);
}

// Proposal summaries must use the same readable names as creator cards.
{
 const names = ['𝗘𝗟 𝗦𝗨𝗣𝗘𝗥 𝗠𝗔𝗠𝗔 — 𝗟𝗜𝗡𝗔𝗛 𝗔𝗧𝗧𝗜𝗔', '𝙍𝘼𝙉𝘼 𝙉𝙊𝙐𝙈𝘼𝙉', 'مارك بحورى'];
 const optionDoc = {...doc, template:'creator-list', summary:{creatorCount:3,grandTotal:'100 EGP'}, creatorGroups:names.map((creator,i)=>({...group,creator,itemIds:[String(i)]}))} as unknown as QuotationDocument;
 const proposal = {...optionDoc,proposalOptions:[{recommended:true,document:optionDoc}]} as QuotationDocument;
 const output=buildRedesignedQuotationCreatorList(proposal);
 assert.ok(output.includes('EL SUPER MAMA — LINAH ATTIA'));
 assert.ok(output.includes('RANA NOUMAN'));
 assert.ok(output.includes('مارك بحورى'));
 assert.ok(!output.includes('𝗘𝗟'));
 assert.ok(!output.includes('𝙍𝘼𝙉𝘼'));
 assert.ok(!output.includes('&#9733;'));
 assert.ok(output.includes('<svg class="proposal-star"'));
}

const groupIdentityReport = buildQuotationCreatorListHtml({...doc, template:'creator-list', reportPartnerName:'WPP & Group'});
assert.match(groupIdentityReport, /alt="Thinkway"><span class="report-partner-name" dir="auto">WPP &amp; Group<\/span>/);
assert.match(buildQuotationCreatorListHtml({...doc, template:'creator-list'}), /report-partner-name" dir="auto">Client<\/span>/);
assert.ok(groupIdentityReport.includes('@media print{.mosaic{filter:none!important}}'));
assert.equal((groupIdentityReport.match(/<article class="creator-card">/g)||[]).length,17);

// Multiline formatting must not change card geometry, offer grouping, or pagination.
{
 const description='[b]'+'W'.repeat(390)+'\nW\nW\nW\nW\nW[/b]';
 const long={...doc,creatorGroups:[{...group,rows:[{...row,serviceDescription:'W'.repeat(400),formattedServiceDescription:description,totalInvestment:'115 EGP'},{...row,serviceDescription:'Second service',totalInvestment:'230 EGP'}]}]} as unknown as QuotationDocument;
 const output=buildRedesignedQuotationCreatorList(long);
 assert.equal((output.match(/<article class="creator-card">/g)||[]).length,1);
 assert.ok(output.includes('grid-column:span 2'));
 assert.ok(!output.includes('.cards .portrait{height:200px}'));
 const six=buildRedesignedQuotationCreatorList({...long,creatorGroups:Array(6).fill(long.creatorGroups[0])});
 assert.ok(six.includes('4 / 4'), 'Six creators retain one card page, plus cover, overview and closing');
 assert.ok(output.includes('<strong>'+'W'.repeat(390)+'<br>W'));
 assert.ok(!output.includes('[b]'));
 assert.ok(output.includes('115') && output.includes('230'));
}

// Creator-card scope appears once even when the generated description adds a
// heading, rich text or line breaks. Additional written terms remain intact.
{
 const deliverables='1× IG Reel + 1× IG Story + 1× Mirrored TT';
 for(const listView of [false,true]) for(const formattedServiceDescription of ['Deliverables · '+deliverables,'[b]Deliverables · 1× IG Reel[/b]\n1× IG Story\n1× Mirrored TT','Deliverables · 1x IG Reel + 1× IG Story + 1× Mirrored TT']) {
  const result=buildRedesignedQuotationCreatorList({...doc,listView,creatorGroups:[{...group,rows:[{...row,option:'Deliverables',serviceDescription:'Deliverables · '+deliverables,formattedServiceDescription,deliverables,totalInvestment:'363,000 EGP',clientCost:'330,000 EGP',af:'33,000 EGP',afPct:'10%'}]}]} as QuotationDocument);
  const cards=result.slice(result.indexOf('<article class="creator-card">'),result.indexOf('<div class="glance"'));
  for(const item of ['IG Reel','IG Story','Mirrored TT']) assert.equal(cards.split(item).length-1,1,`${item} occurs once in ${listView?'horizontal':'card'} scope`);
  assert.ok(cards.includes('363,000<small>EGP</small>'));
 }
 const result=buildRedesignedQuotationCreatorList({...doc,creatorGroups:[{...group,rows:[{...row,formattedServiceDescription:'[b]1× IG Reel[/b]\nPublish on 15 December. No usage rights.',deliverables,totalInvestment:'100 EGP'}]}]} as QuotationDocument);
 const card=result.match(/<article class="creator-card">[\s\S]*?<\/article>/)?.[0]??'';
 assert.equal(card.split('IG Reel').length-1,1);
 assert.ok(card.includes('<strong>1× IG Reel</strong>'));
 assert.ok(card.includes('Publish on 15 December. No usage rights.'));
 assert.ok(card.includes('IG Story')&&card.includes('Mirrored TT'));
}
