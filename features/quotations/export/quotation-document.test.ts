import assert from "node:assert/strict";

import { computeAgencyFee } from "@/lib/commercial/commercial-engine";
import { otherServiceSeed } from "@/lib/commercial/other-service";
import { QUOTATION_CLIENT_LABELS } from "@/features/quotations/constants";
import { buildQuotationDocument } from "@/features/quotations/export/quotation-document";
import { buildQuotationHtml, renderMoney } from "@/features/quotations/export/quotation-html";
import {
  selectShowcasePublicationShots,
  SHOWCASE_PUBLICATION_SHOT_LIMIT,
} from "@/features/quotations/export/quotation-export-publications";
import { resolveQuotationTemplate } from "@/features/quotations/export/quotation-template";
import { QUOTATION_TEMPLATE_OPTIONS } from "@/features/quotations/export/quotation-template";
import type { QuotationDetail, QuotationItemRow } from "@/features/quotations/types";
import {
  computeLiveQuotationTotals,
  computeQuotationRowComputed,
  type QuotationRowDraft,
} from "@/features/quotations/quotation-row-math";
import { formatCreatorCount } from "@/features/discovery/components/creator-search/creator-search-utils";
import { quotationCreatorDuplicateKey } from "@/features/quotations/export/quotation-export-utils";
import { forecastCreator } from "@/lib/campaign-forecast";
import type { CreatorRecentPublication } from "@/lib/creators/types";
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

// Supplier services survive every report without appearing as social creators or exposing cost.
{
  const service = mockItem({ ...otherServiceSeed({ vendorId: "11111111-1111-4111-8111-111111111111", title: "Videography QA", description: "Shoot & editing <scope>", cost: 8123, revenue: 12000, currency: "EGP", agencyFeePercent: 10 }, "Private supplier"),
    id: "service-qa", cost_egp: 8123, revenue_egp: 12000, af_value: 1200, af_value_egp: 1200 });
  for (const option of QUOTATION_TEMPLATE_OPTIONS) {
    const doc = buildQuotationDocument(mockDetail({ items: [service], total_revenue_egp: 12000, total_af_egp: 1200 }), { template: option.value });
    assert.equal(doc.creatorGroups.length, 0);
    assert.equal(doc.otherServiceRows?.length, 1);
    const html = buildQuotationHtml(doc);
    assert.ok(html.includes("other-services-page"), option.value);
    assert.ok(html.includes("Videography QA"), option.value);
    assert.ok(html.includes("&lt;scope&gt;"), option.value);
    assert.ok(!html.includes("Private supplier"), option.value);
    assert.ok(!html.includes("8,123"), option.value);
  }
}

// Template resolver
{
  assert.equal(resolveQuotationTemplate(undefined), "detailed");
  assert.equal(resolveQuotationTemplate("detailed"), "detailed");
  assert.equal(resolveQuotationTemplate("lump-sum"), "lump-sum");
  assert.equal(resolveQuotationTemplate("showcase"), "showcase");
  assert.equal(resolveQuotationTemplate("showcase-lump-sum"), "showcase-lump-sum");
  assert.equal(resolveQuotationTemplate("pitch"), "pitch");
  assert.equal(resolveQuotationTemplate("pitch-lump-sum"), "pitch-lump-sum");
  assert.equal(resolveQuotationTemplate("unknown"), "detailed");
}

// Money renderer keeps amount and currency inline
{
  const html = renderMoney("1,333.33 EGP");
  assert.ok(html.includes('class="money-amount"'));
  assert.ok(html.includes('class="money-currency"'));
  assert.ok(html.includes("1,333.33"));
  assert.ok(html.includes("EGP"));
}

// AF = revenue × (AF% / 100)
{
  const af = computeAgencyFee({ revenue: 1333.33, afPct: 10, gpValue: 333.33 });
  assert.equal(af.afValue, 133.33);
  assert.ok(Math.abs(af.agencyMargin - 466.66) < 0.01);
}

// Live totals include AF
{
  const draft: QuotationRowDraft = {
    id: "a",
    mode: "cost_gp_pct",
    cost: 1000,
    costCurrency: "EGP",
    gpPct: 25,
    revenue: 0,
    gpValue: 0,
    afPct: 10,
    fxRateToEgp: 1,
  };
  const row = computeQuotationRowComputed(draft);
  assert.equal(row.afValueEgp, 133.33);
  assert.ok(Math.abs(row.agencyMarginEgp - (row.gpValueEgp + row.afValueEgp)) < 0.02);
  const totals = computeLiveQuotationTotals([draft]);
  assert.equal(totals.totalAfValueEgp, 133.33);
  assert.ok(
    Math.abs(totals.totalAgencyMarginEgp - (totals.totalGpValueEgp + totals.totalAfValueEgp)) <
      0.02
  );
}

{
  const doc = buildQuotationDocument(mockDetail());
  assert.equal(doc.serial, "QT-26-1");
  assert.equal(doc.template, "detailed");
  assert.ok(doc.preparedForLine.includes("Acme Corp"));
  assert.ok(doc.termsSections.length >= 5);
  assert.ok(
    !doc.commercialKpis.some((k) => k.label === QUOTATION_CLIENT_LABELS.totalClientCost),
    "Client cost belongs in AF summary, not KPI strip"
  );
  assert.ok(
    doc.commercialKpis.some((k) => k.label === "Total agency fee"),
    "Client KPIs include AF total"
  );
  assert.ok(
    !doc.commercialKpis.some((k) => k.label === QUOTATION_CLIENT_LABELS.totalAgencyMargin),
    "Agency margin must not appear in client document KPIs"
  );
  assert.ok(
    !doc.commercialKpis.some((k) => k.label === "Total Revenue"),
    "Agency revenue label must not appear in document KPIs"
  );
  assert.ok(
    !doc.commercialKpis.some((k) => k.label === "Total Cost"),
    "Internal cost KPI must not appear in detailed client document"
  );
  assert.equal(doc.rows[0]?.afPct, "10%");
  assert.equal(doc.summary.grandTotal, "1,467 EGP");
}

{
  const lumpDoc = buildQuotationDocument(mockDetail(), { template: "lump-sum" });
  assert.equal(lumpDoc.template, "lump-sum");
  assert.ok(
    lumpDoc.commercialKpis.some((k) => k.label === QUOTATION_CLIENT_LABELS.lumpSumCost)
  );
  assert.ok(lumpDoc.commercialKpis.some((k) => k.label === QUOTATION_CLIENT_LABELS.totalCost));
}

{
  const html = buildQuotationHtml(buildQuotationDocument(mockDetail()));
  assert.ok(html.includes("Client Quotation"));
  assert.ok(html.includes('class="logo rev"'));
  assert.ok(html.includes("THINK<b>WAY</b>"));
  assert.ok(html.includes("Terms &amp; conditions"));
  assert.ok(html.includes("Influencer marketing proposal prepared exclusively for Acme Corp"));
  assert.ok(html.includes("page-break"));
  assert.ok(html.includes("cpage") || html.includes("page-break-after"));
  assert.ok(html.includes("Client investment"));
  assert.ok(html.includes("Gross fees (EGP)"));
  assert.ok(html.includes(QUOTATION_CLIENT_LABELS.totalClientCost));
  assert.ok(html.includes(">Tier<"));
  assert.ok(html.includes(">Deliverable<"));
  assert.ok(html.includes(">Platform<"));
  assert.ok(html.includes("fee-avatar"));
  assert.ok(html.includes("creator-name"));
  assert.ok(html.includes("Creators by category"));
  assert.ok(html.includes("summary-overview-page"), "Summary overview uses dedicated page-2 class");
  assert.ok(html.includes("Creator mix"), "Tier mix title present");
  assert.ok(html.includes("tier-breakdown-table"), "Tier breakdown table rendered");
  assert.ok(html.includes(">Creator<"), "Tier breakdown includes Creator column");
  assert.ok(!html.includes(">EG Audience %<"), "Tier breakdown must not include EG Audience column");
  assert.ok(
    !html.includes("tier-breakdown-grand-total"),
    "Detailed creator mix must not show TOTAL INVESTMENT price banner"
  );
  assert.ok(html.includes("cpage"), "Fixed full-bleed page boxes");
  const coverEnd = html.indexOf("</section>");
  const categoryPos = html.indexOf("Creators by category");
  const tierPos = html.indexOf("Creator mix");
  const commercialPos = html.indexOf("Commercial summary");
  const termsPos = html.indexOf("Terms &amp; conditions");
  assert.ok(categoryPos > coverEnd, "Category summary appears after cover page");
  assert.ok(tierPos > coverEnd, "Tier mix appears after cover page");
  assert.ok(
    commercialPos < 0 || tierPos < commercialPos,
    "Tier mix appears before commercial section"
  );
  assert.ok(categoryPos < termsPos, "Category summary appears before terms");
  assert.ok(html.includes("platform-cell"), "Platform column appears in client fee table");
  const commercialSectionStart = html.indexOf('id="section-commercial"');
  const commercialSectionHtml =
    commercialSectionStart >= 0 ? html.slice(commercialSectionStart) : html;
  assert.ok(
    !commercialSectionHtml.includes(">Followers<"),
    "Followers column must not appear in client fee table"
  );
  assert.ok(!html.includes("Agency fee (AF)"), "Per-line AF must not appear in client line table");
  assert.ok(!html.includes(">AF %<"), "Per-line AF % must not appear in client line table");
  assert.ok(!html.includes(">Revenue<"), "Revenue column header must not appear in HTML");
  assert.ok(!html.includes("Total Revenue"), "Total Revenue label must not appear in HTML");
  assert.ok(!html.includes("Budget (Revenue)"), "Cover hero must not use Budget (Revenue)");
  assert.ok(!html.includes(">Unit Cost<"), "Unit Cost column must not appear in client preview");
  assert.ok(!html.includes(">GP<"), "GP column must not appear in client preview");
  assert.ok(!html.includes(">GP%<"), "GP% column must not appear in client preview");
  assert.ok(!html.includes("Gross Profit"), "Gross Profit must not appear in client preview");
  const summaryStart = html.indexOf('class="summary-box');
  const summaryHtml = summaryStart >= 0 ? html.slice(summaryStart) : html;
  assert.ok(summaryHtml.includes(QUOTATION_CLIENT_LABELS.totalClientCost));
  assert.ok(summaryHtml.includes("Total agency fee"), "AF total remains in client summary");
  assert.ok(summaryHtml.includes("Total cost incl. AF"));
  assert.ok(
    !summaryHtml.includes(QUOTATION_CLIENT_LABELS.totalAgencyMargin),
    "Agency margin must not appear in detailed client export"
  );
}

{
  const sentDetail = mockDetail({
    status: "sent",
    version: "v2.0",
    serial_number: "QT-2026-0009-V2",
    issue_date: "2026-08-01",
    validity_date: "2026-12-31",
    is_expired: false,
    valid_days_remaining: 149,
  });
  const doc = buildQuotationDocument(sentDetail);
  assert.equal(doc.status, "sent");
  assert.equal(doc.statusLabel, "Sent");
  const html = buildQuotationHtml(doc);
  assert.ok(html.includes("SENT"), "Cover page shows Sent status from quotations.status");
  assert.ok(html.includes("v2.0 ·"), "Cover page includes document version label");
  assert.ok(!html.includes("DRAFT"), "Cover page must not show Draft when status is sent");
}

{
  const lumpHtml = buildQuotationHtml(
    buildQuotationDocument(mockDetail(), { template: "lump-sum" })
  );
  assert.ok(lumpHtml.includes("Lump Sum"));
  assert.ok(lumpHtml.includes("Lump-sum engagement"));
  assert.ok(lumpHtml.includes("creator"));
  assert.ok(lumpHtml.includes("fee-avatar"));
  assert.ok(lumpHtml.includes(QUOTATION_CLIENT_LABELS.lumpSumCost));
  assert.ok(lumpHtml.includes(QUOTATION_CLIENT_LABELS.totalCost));
  assert.ok(!lumpHtml.includes(">AF %<"), "Lump sum must not show per-line AF % table");
  assert.ok(
    !lumpHtml.includes("Gross fees (EGP)"),
    "Lump sum creator roster must not show per-creator pricing"
  );
  assert.ok(!lumpHtml.includes('class="creator-list"'), "Lump sum must use fee table, not bullet list");
}

{
  const showcaseDoc = buildQuotationDocument(mockDetail(), { template: "showcase" });
  assert.equal(showcaseDoc.template, "showcase");
  assert.ok(
    !showcaseDoc.commercialKpis.some((k) => k.label === QUOTATION_CLIENT_LABELS.totalAgencyFee),
    "Showcase KPIs must not include pricing"
  );
  assert.equal(showcaseDoc.creatorGroups[0]?.engagementRate, "3.00%");
  assert.equal(showcaseDoc.creatorGroups[0]?.followers, "10K");
  assert.equal(showcaseDoc.creatorGroups[0]?.platformMetrics[0]?.followers, "10K");
  assert.deepEqual(showcaseDoc.creatorGroups[0]?.publicationShots, []);
}

{
  const pubs: CreatorRecentPublication[] = [
    {
      url: "https://www.instagram.com/p/A/",
      thumbnail: "https://cdn.example.com/a.jpg",
      likes: 10,
      comments: 1,
      views: null,
      posted_at: null,
      caption: "Post A",
    },
    {
      url: "https://www.instagram.com/p/B/",
      thumbnail: null,
      likes: 5,
      comments: 0,
      views: null,
      posted_at: null,
      caption: "No thumb",
    },
    {
      url: "https://www.instagram.com/p/C/",
      thumbnail: "https://cdn.example.com/c.jpg",
      likes: 20,
      comments: 2,
      views: null,
      posted_at: null,
      caption: "Post C",
    },
  ];
  const shots = selectShowcasePublicationShots(pubs, 6);
  assert.equal(shots.length, 3, "Thumbs plus postUrl-only rows for embed fallback");
  assert.equal(shots[0]?.imageUrl, "https://cdn.example.com/a.jpg");
  assert.equal(shots[1]?.imageUrl, "https://cdn.example.com/c.jpg");
  assert.equal(shots[2]?.imageUrl, "");
  assert.equal(shots[2]?.postUrl, "https://www.instagram.com/p/B/");
  assert.equal(SHOWCASE_PUBLICATION_SHOT_LIMIT, 6);
}

{
  const item = mockItem({ influencer_id: "inf-1", unified_id: "inf:inf-1" });
  const creatorKey = quotationCreatorDuplicateKey(item);
  const showcaseDoc = buildQuotationDocument(mockDetail({ items: [item] }), {
    template: "showcase",
    publicationShotsByCreatorKey: new Map([
      [
        creatorKey,
        [
          {
            imageUrl: "data:image/jpeg;base64,abc",
            postUrl: "https://www.instagram.com/p/XYZ/",
            caption: "Look",
          },
        ],
      ],
    ]),
  });
  assert.equal(showcaseDoc.creatorGroups[0]?.publicationShots.length, 1);
  const showcaseHtml = buildQuotationHtml(showcaseDoc);
  assert.ok(showcaseHtml.includes("Recent publications"));
  assert.ok(showcaseHtml.includes("showcase-pubs-grid"));
  assert.ok(showcaseHtml.includes("showcase-pub-thumb"));
  assert.ok(showcaseHtml.includes("data:image/jpeg;base64,abc"));
  assert.ok(showcaseHtml.includes("https://www.instagram.com/p/XYZ/"));
}

{
  const item = mockItem({ influencer_id: "inf-1", unified_id: "inf:inf-1" });
  const creatorKey = quotationCreatorDuplicateKey(item);
  const previewHtml = buildQuotationHtml(
    buildQuotationDocument(mockDetail({ items: [item] }), {
      template: "showcase",
      publicationShotsByCreatorKey: new Map([
        [
          creatorKey,
          [
            {
              imageUrl: "data:image/jpeg;base64,abc",
              postUrl: "https://www.instagram.com/p/GOOD/",
              caption: null,
            },
            {
              imageUrl: "",
              postUrl: "https://www.instagram.com/p/MISSING/",
              caption: null,
            },
          ],
        ],
      ]),
    })
  );
  const pdfHtml = buildQuotationHtml(
    buildQuotationDocument(mockDetail({ items: [item] }), {
      template: "showcase",
      publicationShotsByCreatorKey: new Map([
        [
          creatorKey,
          [
            {
              imageUrl: "data:image/jpeg;base64,abc",
              postUrl: "https://www.instagram.com/p/GOOD/",
              caption: null,
            },
            {
              imageUrl: "",
              postUrl: "https://www.instagram.com/p/MISSING/",
              caption: null,
            },
          ],
        ],
      ]),
    }),
    { forPdf: true }
  );
  assert.ok(previewHtml.includes("data:image/jpeg;base64,abc"));
  assert.ok(pdfHtml.includes("data:image/jpeg;base64,abc"));
  assert.equal(
    previewHtml.includes("data:image/jpeg;base64,abc"),
    pdfHtml.includes("data:image/jpeg;base64,abc"),
    "preview and PDF resolve the same publication data URI"
  );
  assert.ok(
    previewHtml.includes('class="pub showcase-pub-card" aria-hidden="true"'),
    "unusable publication image becomes a clean placeholder, not a pixelated thumb"
  );
  assert.ok(
    pdfHtml.includes('class="pub showcase-pub-card" aria-hidden="true"'),
    "PDF uses the same placeholder for an unusable publication image"
  );
  assert.ok(!previewHtml.includes('src=""'));
}

{
  const item = mockItem({ influencer_id: "inf-1", unified_id: "inf:inf-1" });
  const creatorKey = quotationCreatorDuplicateKey(item);
  const showcaseHtml = buildQuotationHtml(
    buildQuotationDocument(mockDetail({ items: [item] }), {
      template: "showcase",
      publicationShotsByCreatorKey: new Map([
        [
          creatorKey,
          [
            {
              imageUrl: "https://scontent.cdninstagram.com/v/expired.jpg",
              postUrl: "https://www.instagram.com/p/ali123/",
              caption: null,
              imageProxyUrl: "/api/creators/publication-preview?src=expired&postUrl=ali",
            },
          ],
        ],
      ]),
    }),
    { siteOrigin: "https://app.thinkway.test" }
  );
  assert.ok(
    showcaseHtml.includes(
      "https://app.thinkway.test/api/creators/publication-preview?src=expired&amp;postUrl=ali"
    ),
    "Showcase uses absolute proxy URL when CDN embed fails"
  );
}

{
  const showcaseHtml = buildQuotationHtml(
    buildQuotationDocument(mockDetail(), { template: "showcase" })
  );
  assert.ok(showcaseHtml.includes("Showcase"));
  assert.ok(
    showcaseHtml.includes("Showcase Quotation — Test Quotation"),
    "Showcase cover/title uses Showcase Quotation prefix"
  );
  assert.ok(showcaseHtml.includes("sc-avatar"));
  assert.ok(showcaseHtml.includes("showcase-creator-page"));
  assert.ok(showcaseHtml.includes("Creator roster (1)"));
  assert.ok(showcaseHtml.includes("Proposed deliverable"));
  assert.ok(showcaseHtml.includes("sc-metric"));
  assert.ok(showcaseHtml.includes("Creator A") || showcaseHtml.includes("@creator"));
  assert.ok(showcaseHtml.includes("Recent publications"));
  assert.ok(
    showcaseHtml.includes("No publication screenshots available for this creator."),
    "Showcase shows empty-state when no publication screenshots"
  );
  assert.ok(!showcaseHtml.includes("Terms &amp; conditions"), "Showcase deck omits terms");
  assert.ok(
    showcaseHtml.includes("Client Investment") || showcaseHtml.includes("Client investment"),
    "Showcase cover/summary includes client investment"
  );
  assert.ok(showcaseHtml.includes("Total after Fees"), "Showcase shows total after fees");
  assert.ok(showcaseHtml.includes("Creator category"), "Showcase metric leads with category");
  assert.ok(!showcaseHtml.includes('id="section-commercial"'), "Showcase omits commercial summary");
}

{
  const showcaseLumpDoc = buildQuotationDocument(mockDetail(), {
    template: "showcase-lump-sum",
  });
  assert.equal(showcaseLumpDoc.template, "showcase-lump-sum");
  assert.ok(
    showcaseLumpDoc.commercialKpis.some((k) => k.label === QUOTATION_CLIENT_LABELS.lumpSumCost),
    "Showcase lump sum KPIs include lump sum cost"
  );
  assert.ok(
    showcaseLumpDoc.commercialKpis.some((k) => k.label === QUOTATION_CLIENT_LABELS.totalCost),
    "Showcase lump sum KPIs include total cost"
  );
  assert.deepEqual(showcaseLumpDoc.creatorGroups[0]?.publicationShots, []);
}

{
  const showcaseLumpHtml = buildQuotationHtml(
    buildQuotationDocument(mockDetail(), { template: "showcase-lump-sum" })
  );
  assert.ok(
    showcaseLumpHtml.includes("Showcase Quotation — Test Quotation"),
    "Showcase lump sum cover/title uses Showcase Quotation prefix (no Lump Sum in header)"
  );
  assert.ok(
    !showcaseLumpHtml.includes("Showcase Quotation Lump Sum"),
    "Showcase lump sum export must not say Lump Sum in title"
  );
  assert.ok(showcaseLumpHtml.includes(" · Showcase"));
  assert.ok(
    !showcaseLumpHtml.includes(" · Showcase Lump Sum"),
    "Showcase lump sum kicker is · Showcase only"
  );
  assert.ok(showcaseLumpHtml.includes("sc-avatar"));
  assert.ok(showcaseLumpHtml.includes("showcase-creator-page"));
  assert.ok(showcaseLumpHtml.includes("showcase-creator-sheet"));
  assert.ok(showcaseLumpHtml.includes('class="quotation-export-preview quotation-showcase quotation-report"'));
  assert.ok(showcaseLumpHtml.includes("Creator roster (1)"));
  assert.ok(showcaseLumpHtml.includes("Proposed deliverable"));
  assert.ok(showcaseLumpHtml.includes("Commercial summary"));
  assert.ok(showcaseLumpHtml.includes(QUOTATION_CLIENT_LABELS.lumpSumCost));
  assert.ok(showcaseLumpHtml.includes(QUOTATION_CLIENT_LABELS.totalCost));
  assert.ok(
    showcaseLumpHtml.includes("Client Investment") ||
      showcaseLumpHtml.includes("Client investment"),
    "Showcase lump sum cover/summary includes client investment before fees"
  );
  assert.ok(showcaseLumpHtml.includes("Total after Fees"));
  assert.ok(
    !showcaseLumpHtml.includes("Gross fees (EGP)"),
    "Showcase lump sum must not show per-creator pricing"
  );
  assert.ok(!showcaseLumpHtml.includes("Fees (EGP)"), "Showcase lump sum hides fees column");
  assert.ok(!showcaseLumpHtml.includes('class="sc-fee-pill"'));
  assert.ok(!showcaseLumpHtml.includes("Terms &amp; conditions"), "Showcase lump sum omits terms");
}

{
  const hiddenShowcase = buildQuotationDocument(mockDetail({ hideCostAndFees: true }), {
    template: "showcase",
  });
  assert.equal(hiddenShowcase.hideCostAndFees, true);
  const hiddenHtml = buildQuotationHtml(hiddenShowcase);
  assert.ok(hiddenHtml.includes("TOTAL INVESTMENT"), "Hide cost keeps Total Investment");
  assert.ok(hiddenHtml.includes("Total Investment"));
  assert.ok(!hiddenHtml.includes("Client investment"));
  assert.ok(!hiddenHtml.includes("Client Investment"));
  assert.ok(!hiddenHtml.includes("Total after Fees"));
  assert.ok(!hiddenHtml.includes('class="totals showcase-invest-totals'));
  assert.ok(!hiddenHtml.includes('class="sc-fee-pill"'));
}

{
  const hiddenLumpDoc = buildQuotationDocument(mockDetail({ hideCostAndFees: true }), {
    template: "showcase-lump-sum",
  });
  assert.ok(
    hiddenLumpDoc.commercialKpis.some((kpi) => kpi.label === "Total Investment"),
    "Hidden cost KPIs keep Total Investment only"
  );
  assert.ok(
    !hiddenLumpDoc.commercialKpis.some((kpi) => kpi.label === QUOTATION_CLIENT_LABELS.lumpSumCost)
  );
  assert.ok(
    !hiddenLumpDoc.commercialKpis.some((kpi) => kpi.label === QUOTATION_CLIENT_LABELS.totalAgencyFee)
  );
  const hiddenLumpHtml = buildQuotationHtml(hiddenLumpDoc);
  assert.ok(hiddenLumpHtml.includes("TOTAL INVESTMENT"));
  assert.ok(!hiddenLumpHtml.includes("Total after Fees"));
  assert.ok(!hiddenLumpHtml.includes("Client investment"));
}

{
  const hiddenDetailed = buildQuotationHtml(
    buildQuotationDocument(mockDetail({ hideCostAndFees: true }))
  );
  assert.ok(hiddenDetailed.includes("Total Investment"));
  assert.ok(!hiddenDetailed.includes("Total agency fee"));
  assert.ok(!hiddenDetailed.includes("Total cost incl. AF"));
}

{
  const showcaseNamed = buildQuotationHtml(
    buildQuotationDocument(
      mockDetail({ name: "Quotation — TUNA DOLPHIN – DELTA CAMPAIGN" }),
      { template: "showcase" }
    )
  );
  assert.ok(
    showcaseNamed.includes("Showcase Quotation — TUNA DOLPHIN – DELTA CAMPAIGN"),
    "Showcase rewrites Quotation — prefix to Showcase Quotation —"
  );
  assert.ok(
    showcaseNamed.includes("<h1>Showcase Quotation — TUNA DOLPHIN – DELTA CAMPAIGN</h1>"),
    "Showcase cover h1 uses Showcase Quotation prefix"
  );

  const showcaseLumpNamed = buildQuotationHtml(
    buildQuotationDocument(
      mockDetail({ name: "Quotation — TUNA DOLPHIN – DELTA CAMPAIGN" }),
      { template: "showcase-lump-sum" }
    )
  );
  assert.ok(
    showcaseLumpNamed.includes(
      "Showcase Quotation — TUNA DOLPHIN – DELTA CAMPAIGN"
    ),
    "Showcase lump sum rewrites Quotation — prefix without Lump Sum"
  );
  assert.ok(
    showcaseLumpNamed.includes(
      "<h1>Showcase Quotation — TUNA DOLPHIN – DELTA CAMPAIGN</h1>"
    ),
    "Showcase lump sum cover h1 matches Showcase Quotation — {name}"
  );
  assert.ok(
    !showcaseLumpNamed.includes("Lump Sum —"),
    "Showcase lump sum cover must not include Lump Sum in the title"
  );

  const detailedNamed = buildQuotationHtml(
    buildQuotationDocument(
      mockDetail({ name: "Quotation — TUNA DOLPHIN – DELTA CAMPAIGN" }),
      { template: "detailed" }
    )
  );
  assert.ok(
    detailedNamed.includes("<h1>Quotation — TUNA DOLPHIN – DELTA CAMPAIGN</h1>"),
    "Detailed template keeps original Quotation — title"
  );
  assert.ok(
    !detailedNamed.includes("Showcase Quotation —"),
    "Detailed template must not use Showcase Quotation prefix"
  );
}

{
  const detailDoc = buildQuotationDocument(mockDetail(), {
    template: "detailed",
    publicationShotsByCreatorKey: new Map([
      [
        "any",
        [{ imageUrl: "https://cdn.example.com/x.jpg", postUrl: null, caption: null }],
      ],
    ]),
  });
  assert.deepEqual(
    detailDoc.creatorGroups[0]?.publicationShots,
    [],
    "Detailed template ignores publication shots map"
  );
}

{
  const detail = mockDetail({
    items: [
      mockItem({ id: "item-1", creator_name: null, handle: "fitswithnt", option_number: 1 }),
      mockItem({ id: "item-2", creator_name: null, handle: "fitswithnt", option_number: 2 }),
      mockItem({ id: "item-3", creator_name: null, handle: "reemrafat", option_number: 1 }),
    ],
  });
  const doc = buildQuotationDocument(detail);
  assert.equal(doc.summary.creatorCount, 2);
  assert.equal(doc.creatorGroups.length, 2);
  assert.equal(doc.creatorGroups[0]?.rows.length, 2);
  assert.equal(doc.commercialKpis[0]?.value, "2");
}

{
  const detail = mockDetail({
    items: [
      mockItem({ id: "item-1", influencer_id: "inf-1", engagement_rate: 4, option_number: 1 }),
      mockItem({
        id: "item-2",
        influencer_id: "inf-1",
        engagement_rate: 4,
        option_number: 2,
      }),
      mockItem({ id: "item-3", influencer_id: "inf-2", engagement_rate: 2, option_number: 1 }),
    ],
    estimated_engagement_rate: 3,
  });
  const doc = buildQuotationDocument(detail, { audience: "internal" });
  assert.equal(
    doc.commercialKpis.find((k) => k.label === "Est. Engagement")?.value,
    "3.00%"
  );
  assert.equal(doc.rows[0]?.engagementRate, "4.00%");
  assert.equal(doc.rows[2]?.engagementRate, "2.00%");
}

{
  const igCdn =
    "https://scontent.cdninstagram.com/v/t51.2885-19/example.jpg";
  const detail = mockDetail({
    items: [
      mockItem({
        creator_name: "withpassanteto",
        handle: "withpassanteto",
        profile_image_url: igCdn,
        profile_url: "https://www.instagram.com/withpassanteto/",
        creator_profile_source: {
          displayName: "withpassanteto",
          avatarUrl: igCdn,
          platform: "instagram",
          handle: "withpassanteto",
          profile_url: "https://www.instagram.com/withpassanteto/",
        },
      }),
    ],
  });
  const doc = buildQuotationDocument(detail);
  const proxyPath = doc.creatorGroups[0]?.avatarProxyUrl ?? "";
  assert.ok(proxyPath.includes("/api/creators/avatar"), "CDN avatars get proxy URL for export");
  const html = buildQuotationHtml(doc, { siteOrigin: "http://localhost:3000" });
  assert.ok(
    html.includes("/api/creators/avatar"),
    "HTML should proxy Instagram CDN avatars instead of hotlinking"
  );
}

{
  // Creator group face must follow shortlist/line avatar, not a different platform photo.
  const shortlistAvatar =
    "https://example.supabase.co/storage/v1/object/public/creator-avatars/enrichment/abc/instagram/farahroushdy.jpg";
  const otherPlatformAvatar =
    "https://scontent.cdninstagram.com/v/t51.2885-19/other-creator.jpg?oe=FFFFFFFF";
  const detail = mockDetail({
    items: [
      mockItem({
        creator_name: "Farah Roushdy",
        handle: "farahroushdy",
        profile_image_url: shortlistAvatar,
        creator_profile_source: {
          displayName: "Farah Roushdy",
          avatarUrl: shortlistAvatar,
          platform: "instagram",
          handle: "farahroushdy",
        },
        export_platforms: [
          {
            platform: "tiktok",
            handle: "farahroushdy",
            followers: 1000,
            engagement_rate: 1,
            avg_views: 100,
            profile_url: "https://www.tiktok.com/@farahroushdy",
            avatar_url: otherPlatformAvatar,
          },
        ],
      } as Partial<QuotationItemRow>),
    ],
  });
  const doc = buildQuotationDocument(detail);
  assert.equal(doc.creatorGroups[0]?.avatarUrl, shortlistAvatar);
}

{
  const item = mockItem({
    creator_categories: ["Beauty", "Lifestyle"],
  });
  const detail = mockDetail({
    items: [
      item,
      mockItem({
        id: "item-2",
        influencer_id: "inf-2",
        unified_id: "inf:inf-2",
        creator_name: "Creator B",
        handle: "@creatorb",
        creator_categories: ["Beauty, Sport"],
        sort_order: 1,
      }),
    ],
  });
  const detailedDoc = buildQuotationDocument(detail, { template: "detailed" });
  assert.deepEqual(detailedDoc.creatorGroups[0]?.categories, ["Beauty", "Lifestyle"]);
  assert.deepEqual(
    detailedDoc.summary.categoryBreakdown.map((row) => [row.label, row.count]),
    [
      ["Beauty", 2],
      ["Lifestyle", 1],
      ["Sports", 1],
    ]
  );
  assert.ok(
    detailedDoc.summary.insightBullets.some((bullet) => bullet.includes("Category mix"))
  );

  const detailedHtml = buildQuotationHtml(detailedDoc);
  assert.ok(detailedHtml.includes("Beauty"));
  assert.ok(detailedHtml.includes("Lifestyle"));
  assert.ok(detailedHtml.includes("Sport"));
  assert.ok(detailedHtml.includes("creators"));

  const showcaseHtml = buildQuotationHtml(
    buildQuotationDocument(detail, { template: "showcase" })
  );
  assert.ok(showcaseHtml.includes("Investment summary"));
  assert.ok(showcaseHtml.includes("Creators &amp; fees") || showcaseHtml.includes("Creators & fees"));
  assert.ok(showcaseHtml.includes("Beauty, Lifestyle"));
  assert.ok(
    showcaseHtml.includes("<th>Category</th>"),
    "Showcase creator roster includes Category column (split from Tier)"
  );
  assert.ok(
    showcaseHtml.includes('class="categories-cell"'),
    "Showcase creator roster renders categories per creator"
  );
  assert.ok(showcaseHtml.includes("cpage"), "Showcase uses fixed full-bleed pages");
  assert.ok(showcaseHtml.includes("Let's build something worth watching"));

  const showcaseLumpHtml = buildQuotationHtml(
    buildQuotationDocument(detail, { template: "showcase-lump-sum" })
  );
  assert.ok(
    showcaseLumpHtml.includes("<th>Category</th>"),
    "Showcase lump sum creator roster includes Category column (split from Tier)"
  );
  assert.ok(showcaseLumpHtml.includes("Beauty"));
  assert.ok(showcaseLumpHtml.includes("Lifestyle"));
}

{
  const detail = mockDetail({
    items: [
      mockItem({
        id: "item-1",
        influencer_id: "inf-1",
        creator_categories: ["Beauty", "Lifestyle"],
        option_number: 1,
      }),
      mockItem({
        id: "item-2",
        influencer_id: "inf-1",
        creator_categories: ["Beauty", "Lifestyle"],
        option_number: 2,
        sort_order: 1,
      }),
      mockItem({
        id: "item-3",
        influencer_id: "inf-2",
        creator_categories: ["Recipe creator"],
        sort_order: 2,
      }),
    ],
  });
  const doc = buildQuotationDocument(detail, { template: "detailed" });
  assert.equal(doc.summary.creatorCount, 2, "Two unique creators");
  assert.deepEqual(
    doc.summary.categoryBreakdown.map((row) => [row.label, row.count]),
    [
      ["Beauty", 1],
      ["Food", 1],
      ["Lifestyle", 1],
    ],
    "Category summary counts unique creators under main categories"
  );
}

{
  const detail = mockDetail({
    items: [
      mockItem({
        creator_categories: ["Skincare", "Makeup"],
      }),
      mockItem({
        id: "item-2",
        influencer_id: "inf-2",
        creator_categories: ["Housewives", "Lifestyle"],
        sort_order: 1,
      }),
    ],
  });
  const doc = buildQuotationDocument(detail);
  assert.deepEqual(
    doc.summary.categoryBreakdown.map((row) => [row.label, row.count]),
    [
      ["Beauty", 1],
      ["Lifestyle", 1],
      ["Parenting", 1],
    ]
  );
  const tierRows = doc.summary.fullTierBreakdown.sections.flatMap(
    (section) => section.creators
  );
  assert.equal(
    tierRows.find((row) => row.category === "Beauty")?.category,
    "Beauty",
    "Skincare and Makeup roll up to Beauty in tier breakdown"
  );
  assert.equal(
    tierRows.find((row) => row.category.includes("Parenting"))?.category,
    "Lifestyle, Parenting",
    "Tier row shows comma-separated main categories matching category summary buckets"
  );
}

{
  const item = mockItem({ influencer_id: "inf-1", unified_id: "inf:inf-1" });
  const creatorKey = quotationCreatorDuplicateKey(item);
  const showcaseHtml = buildQuotationHtml(
    buildQuotationDocument(mockDetail({ items: [item] }), {
      template: "showcase",
      publicationShotsByCreatorKey: new Map([
        [
          creatorKey,
          [
            {
              imageUrl: "data:image/jpeg;base64,reel",
              postUrl: "https://www.instagram.com/reel/XYZ/",
              caption: "Reel",
              isVideo: true,
            },
            {
              imageUrl: "data:image/jpeg;base64,photo",
              postUrl: "https://www.instagram.com/p/XYZ/",
              caption: "Photo",
              isVideo: false,
            },
          ],
        ],
      ]),
    })
  );
  assert.ok(showcaseHtml.includes('class="pub-play showcase-pub-play"'), "Video shots render play overlay");
  const playCount = (showcaseHtml.match(/class="pub-play showcase-pub-play"/g) ?? []).length;
  assert.equal(playCount, 1, "Only video publications get a play overlay");
}

{
  const detail = mockDetail({
    items: [
      mockItem({
        id: "item-1",
        creator_name: "Noura",
        handle: "noura.eg",
        creator_categories: [],
        followers: 120_000,
        country_code: "EG",
      }),
      mockItem({
        id: "item-2",
        influencer_id: "inf-2",
        creator_name: "Layla",
        handle: "layla_kw",
        creator_categories: [],
        followers: 80_000,
        country_code: "KW",
        sort_order: 1,
      }),
    ],
  });
  const doc = buildQuotationDocument(detail, { template: "detailed" });
  assert.ok(
    doc.summary.categoryBreakdown.some((row) => row.label === "Uncategorized"),
    "Missing categories must not become Lifestyle"
  );
  assert.deepEqual(
    doc.summary.categoryBreakdown.map((row) => row.label),
    ["Uncategorized"],
    "Missing categories remain uncategorized"
  );
}

{
  const detail = mockDetail({
    items: [
      mockItem({
        id: "item-1",
        influencer_id: "inf-1",
        creator_categories: [],
        option_number: 1,
      }),
      mockItem({
        id: "item-2",
        influencer_id: "inf-1",
        creator_categories: ["Recipe creator"],
        option_number: 2,
        sort_order: 1,
      }),
    ],
  });
  const doc = buildQuotationDocument(detail);
  assert.ok(
    doc.creatorGroups[0]?.categories.includes("Recipe creator"),
    "Creator group should merge categories across options"
  );
  assert.deepEqual(
    doc.summary.categoryBreakdown
      .map((row) => [row.label, row.count] as const)
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    [["Food", 1]],
    "Merged option categories should roll up without an invented Lifestyle tag"
  );
  const tierRow = doc.summary.fullTierBreakdown.sections
    .flatMap((section) => section.creators)
    .find((row) => row.category.includes("Food"));
  assert.equal(
    tierRow?.category,
    "Food",
    "Tier row merges categories across options like category summary"
  );
}

{
  const detail = mockDetail({
    items: [
      mockItem({
        id: "item-1",
        influencer_id: "inf-1",
        handle: "foodmom",
        creator_categories: ["Recipe creator", "Housewives"],
      }),
    ],
  });
  const doc = buildQuotationDocument(detail);
  assert.deepEqual(
    doc.summary.categoryBreakdown.map((row) => [row.label, row.count]),
    [
      ["Food", 1],
      ["Parenting", 1],
    ],
    "Food+Parenting creator counts in both category buckets"
  );
  const tierRow = doc.summary.fullTierBreakdown.sections
    .flatMap((section) => section.creators)[0];
  assert.equal(
    tierRow?.category,
    "Food, Parenting",
    "Food+Parenting creator shows same mains in tier row"
  );
}

{
  const detail = mockDetail({
    campaign_name: "Tuna Dolphin Delta",
    items: [
      mockItem({
        id: "item-mega",
        influencer_id: "inf-mega",
        handle: "dr.fitn3ss",
        platform: "instagram",
        followers: 5_500_000,
        engagement_rate: 0.05,
        creator_categories: ["Fitness"],
      }),
      mockItem({
        id: "item-macro",
        influencer_id: "inf-macro",
        handle: "menna_tawfek",
        platform: "instagram",
        followers: 1_200_000,
        engagement_rate: 3.51,
        creator_categories: ["Recipe creator"],
        sort_order: 1,
      }),
      mockItem({
        id: "item-mid",
        influencer_id: "inf-mid",
        handle: "hebaelsopkey",
        platform: "instagram",
        followers: 124_000,
        engagement_rate: 4.01,
        creator_categories: ["Recipe creator"],
        sort_order: 2,
      }),
      mockItem({
        id: "item-micro",
        influencer_id: "inf-micro",
        handle: "withpassanteto",
        platform: "instagram",
        followers: 35_000,
        engagement_rate: 8.43,
        creator_categories: ["Housewives"],
        sort_order: 3,
      }),
    ],
  });
  const doc = buildQuotationDocument(detail);
  assert.equal(doc.summary.fullTierBreakdown.sections.length, 4);
  assert.equal(doc.summary.fullTierBreakdown.sections[0]?.sectionLabel, "CELEBRITY");
  assert.equal(doc.summary.fullTierBreakdown.sections[1]?.sectionLabel, "MEGA");
  assert.equal(doc.summary.fullTierBreakdown.sections[2]?.sectionLabel, "MID");
  assert.equal(doc.summary.fullTierBreakdown.sections[3]?.sectionLabel, "MICRO");
  assert.equal(doc.summary.fullTierBreakdown.sections[0]?.creators[0]?.handle, "dr.fitn3ss");
  assert.equal(
    doc.summary.fullTierBreakdown.sections[0]?.creators[0]?.category,
    "Fitness",
    "Tier row category uses main category rollup"
  );
  assert.equal(
    doc.summary.fullTierBreakdown.sections[1]?.creators[0]?.category,
    "Food",
    "Recipe creator rolls up to Food in tier breakdown"
  );
  assert.equal(
    doc.summary.fullTierBreakdown.sections[3]?.creators[0]?.category,
    "Parenting",
    "Housewives rolls up to Parenting in tier breakdown"
  );
  assert.ok(doc.summary.fullTierBreakdown.title.includes("TUNA DOLPHIN DELTA"));

  const html = buildQuotationHtml(doc);
  assert.ok(html.includes("tier-breakdown-header"));
  assert.ok(html.includes("CELEBRITY"));
  assert.ok(html.includes("MEGA"));
  assert.ok(html.includes("MID"));
  assert.ok(html.includes("MICRO"));
  assert.ok(html.includes("dr.fitn3ss"));
  assert.ok(
    !html.includes("TOTAL INVESTMENT · 4 CREATORS"),
    "Detailed creator mix must not show TOTAL INVESTMENT price banner"
  );
  assert.ok(!html.includes("tier-breakdown-grand-total"));
  assert.ok(!html.includes(">Views<"), "Views column removed from all templates");
  assert.ok(!html.includes("Avg views"), "Avg views column removed from all templates");
  assert.ok(html.includes("cat-bar"), "Line-item categories use full-width bars");
}

{
  const followers = 639_850;
  const platform = "instagram";
  const expectedReach = forecastCreator(
    { creatorKey: "test", followers, platform },
    null
  )?.estimatedReach;
  const detail = mockDetail({
    items: [
      mockItem({
        id: "item-1",
        influencer_id: "inf-hgabr",
        handle: "hgabr",
        platform: null,
        followers: null,
        engagement_rate: null,
        option_number: 1,
      }),
      mockItem({
        id: "item-2",
        influencer_id: "inf-hgabr",
        handle: "hgabr",
        platform,
        followers,
        engagement_rate: 2.15,
        option_number: 2,
        sort_order: 1,
      }),
      mockItem({
        id: "item-3",
        influencer_id: "inf-radwa",
        handle: "radwaadeeel",
        platform: null,
        followers: null,
        option_number: 1,
        sort_order: 2,
      }),
      mockItem({
        id: "item-4",
        influencer_id: "inf-radwa",
        handle: "radwaadeeel",
        creator_profile_source: {
          displayName: "radwaadeeel",
          platform: "instagram",
          handle: "radwaadeeel",
          profile_url: "https://www.instagram.com/radwaadeeel/",
        },
        platform: "instagram",
        followers: 210_000,
        engagement_rate: 4.2,
        option_number: 2,
        sort_order: 3,
      }),
    ],
  });
  const doc = buildQuotationDocument(detail);
  const tierRows = doc.summary.fullTierBreakdown.sections.flatMap(
    (section) => section.creators
  );

  const hgabrRow = tierRows.find((row) => row.handle === "hgabr");
  assert.equal(hgabrRow?.platform, "Instagram", "Platform merges from later option");
  assert.equal(
    hgabrRow?.estimatedReach,
    expectedReach != null ? formatCreatorCount(expectedReach) : "—",
    "Est. reach uses merged followers and platform"
  );

  const radwaRow = tierRows.find((row) => row.handle === "radwaadeeel");
  assert.equal(radwaRow?.platform, "Instagram", "Platform resolves from enriched option");
  assert.notEqual(radwaRow?.estimatedReach, "—", "Est. reach should not be empty when followers exist");
}

{
  const followers = 500_000;
  const detail = mockDetail({
    items: [
      mockItem({
        id: "item-hgabr",
        influencer_id: "inf-hgabr",
        handle: "hgabr",
        platform: null,
        followers,
        engagement_rate: 2.1,
        creator_profile_source: {
          displayName: "hgabr",
          avatarUrl: null,
          platform: null,
          linkedPlatforms: ["instagram", "tiktok"],
          handle: "hgabr",
          profile_url: "https://www.instagram.com/hgabr/",
        },
      }),
    ],
  });
  const doc = buildQuotationDocument(detail);
  const row = doc.summary.fullTierBreakdown.sections
    .flatMap((section) => section.creators)
    .find((entry) => entry.handle === "hgabr");
  assert.equal(
    row?.platform,
    "Instagram, TikTok",
    "Multi-platform creators list all linked platforms in tier export"
  );
  assert.ok(
    row?.platformIcons.includes("instagram") && row?.platformIcons.includes("tiktok"),
    "Tier export carries platform icons for every linked network"
  );
  assert.notEqual(row?.estimatedReach, "—", "Est. reach resolves when followers exist without line platform");
}

{
  const followers = 180_000;
  const detail = mockDetail({
    items: [
      mockItem({
        id: "item-abeer",
        handle: "abeer_kittchen",
        platform: null,
        followers,
        profile_url: "https://www.instagram.com/abeer_kittchen/",
        country_code: "EG",
        creator_profile_source: {
          displayName: "abeer_kittchen",
          avatarUrl: null,
          platform: null,
          handle: "abeer_kittchen",
          profile_url: "https://www.instagram.com/abeer_kittchen/",
        },
      }),
    ],
  });
  const doc = buildQuotationDocument(detail);
  const row = doc.summary.fullTierBreakdown.sections
    .flatMap((section) => section.creators)
    .find((entry) => entry.handle === "abeer_kittchen");
  assert.equal(row?.platform, "Instagram", "Profile URL infers platform for handle-only lines");
  assert.notEqual(row?.estimatedReach, "—", "Est. reach uses inferred Instagram platform");
}

{
  const followers = 42_000;
  const detail = mockDetail({
    items: [
      mockItem({
        id: "item-passant",
        handle: "withpassanteto",
        platform: null,
        followers,
        country_code: "EG",
        creator_profile_source: {
          displayName: "withpassanteto",
          avatarUrl: null,
          platform: null,
          handle: "withpassanteto",
        },
      }),
    ],
  });
  const doc = buildQuotationDocument(detail);
  const row = doc.summary.fullTierBreakdown.sections
    .flatMap((section) => section.creators)
    .find((entry) => entry.handle === "withpassanteto");
  assert.equal(
    row?.platform,
    "Instagram",
    "MENA handle-only creators default to Instagram in tier export"
  );
  assert.notEqual(row?.estimatedReach, "—", "Est. reach defaults platform to Instagram when followers exist");
}

{
  const detail = mockDetail({
    items: [
      mockItem({
        id: "collapse-leader",
        collapse_group_id: "cg-1",
        collapse_label: "Collap",
        creator_name: "Creator A",
        handle: "@creator_a",
        sort_order: 1,
        revenue: 500000,
        revenue_egp: 500000,
        deliverables: [
          { platform: "instagram", type: "instagram_reel", quantity: 1 },
        ],
      }),
      mockItem({
        id: "collapse-follower",
        collapse_group_id: "cg-1",
        collapse_label: "Collap",
        creator_name: "Creator B",
        handle: "@creator_b",
        sort_order: 2,
        revenue: 0,
        revenue_egp: 0,
        deliverables: [],
      }),
    ],
  });
  const doc = buildQuotationDocument(detail);
  assert.equal(doc.collapseContentGroups.length, 1);
  assert.equal(doc.collapseContentGroups[0]?.packages.length, 1);
  assert.equal(doc.collapseContentGroups[0]?.packages[0]?.creators.length, 2);
  assert.match(doc.collapseContentGroups[0]?.packages[0]?.type ?? "", /IG Reel/i);
  assert.equal(
    doc.collapseContentGroups[0]?.packages[0]?.platforms,
    "Instagram",
    "Collap package platform follows leader deliverable, not creator union"
  );

  const feeRows = doc.creatorGroups.flatMap((group) => group.rows);
  assert.equal(
    feeRows.filter((row) => row.isCollapsePackageFollower).length,
    1
  );
  assert.equal(
    feeRows.filter((row) => row.isCollapsePackageLeader).length,
    1
  );
}

{
  const detail = mockDetail({
    items: [
      mockItem({
        id: "collapse-leader",
        influencer_id: "inf-1",
        collapse_group_id: "cg-1",
        collapse_label: "Collap",
        creator_name: "Creator A",
        handle: "@creator_a",
        platform: "instagram",
        sort_order: 1,
        revenue: 500000,
        revenue_egp: 500000,
        deliverables: [{ platform: "tiktok", type: "tiktok_video", quantity: 1 }],
      }),
      mockItem({
        id: "collapse-follower",
        influencer_id: "inf-2",
        collapse_group_id: "cg-1",
        collapse_label: "Collap",
        creator_name: "Creator B",
        handle: "@creator_b",
        platform: "instagram",
        creator_profile_source: {
          linkedPlatforms: ["instagram", "tiktok"],
        } as QuotationItemRow["creator_profile_source"],
        sort_order: 2,
        revenue: 0,
        revenue_egp: 0,
        deliverables: [],
      }),
    ],
  });
  const doc = buildQuotationDocument(detail);
  assert.equal(doc.collapseContentGroups[0]?.packages[0]?.platforms, "TikTok");
}

{
  const detail = mockDetail({
    items: [
      mockItem({ id: "keep-1", creator_name: "Keep Me", handle: "@keep", revenue_egp: 1000, af_value_egp: 100 }),
      mockItem({
        id: "drop-1",
        creator_name: "Drop Me",
        handle: "@drop",
        unified_id: "u-drop",
        revenue_egp: 5000,
        af_value_egp: 500,
      }),
    ],
  });
  const filtered = buildQuotationDocument(detail, { itemIds: ["keep-1"] });
  assert.equal(filtered.summary.creatorCount, 1);
  assert.equal(filtered.creatorGroups.length, 1);
  assert.equal(filtered.creatorGroups[0]?.handle, "@keep");
  assert.ok(filtered.summary.totalClientCost.includes("1,000"));
  assert.ok(!filtered.rows.some((row) => row.handle === "@drop"));
}

console.log("quotation-document.test.ts passed");

// Client workspace exports use the same saved display choices as the page.
{
  const detail = mockDetail({ currency: "EGP", items: [mockItem({cost_currency:"USD", revenue:100, revenue_egp:5000, af_value:10, af_value_egp:500, fx_rate_to_egp:50})] });
  const hidden = buildQuotationDocument(detail, { showOriginalCurrency:false });
  assert.equal(hidden.rows[0].clientCost, "5,000 EGP");
  assert.equal(hidden.rows[0].af, "500 EGP");
  const shown = buildQuotationDocument(detail, { showOriginalCurrency:true });
  assert.equal(shown.rows[0].clientCost, "100 USD");
  assert.equal(shown.rows[0].af, "10 USD");
  const nonEgp = buildQuotationDocument({...detail, currency:"AED"}, { showOriginalCurrency:false, displayFxRateToEgp:10 });
  assert.equal(nonEgp.rows[0].clientCost, "500 AED");
  const sameCurrency = buildQuotationDocument({...detail, currency:"USD"}, { showOriginalCurrency:true, displayFxRateToEgp:50 });
  assert.equal(sameCurrency.rows[0].clientCost, "100 USD");
  const privateDoc = buildQuotationDocument({...detail, hideCostAndFees:true}, { showOriginalCurrency:false });
  assert.equal(privateDoc.hideCostAndFees,true);
  const html = buildQuotationHtml(privateDoc);
  assert.ok(!html.includes("100 USD"));
}

// Quotation versions of the rate-card reports share layouts and never expose internal prices.
{
  for (const template of ["creator-list", "client-list-by-name"] as const) {
    assert.equal(resolveQuotationTemplate(template), template);
    const doc = buildQuotationDocument(mockDetail({ items: [mockItem({creator_name:"List Creator", service_description:"Reel package"})] }), { template, audience:"internal" });
    doc.creatorGroups[0].rows[0].unitCost = "PRIVATE_COST_SENTINEL";
    doc.creatorGroups[0].rows[0].gp = "PRIVATE_GP_SENTINEL";
    const html = buildQuotationHtml(doc);
    assert.ok(html.includes("List Creator"));
    assert.ok(html.includes('class="creator-card"'));
    assert.ok(!html.includes("PRIVATE_COST_SENTINEL"));
    assert.ok(!html.includes("PRIVATE_GP_SENTINEL"));
    if (template === "client-list-by-name") {
      assert.ok(html.includes("Client List by Name"));
      assert.ok(!html.includes("Reel package"));
      assert.ok(!html.includes(doc.rows[0].clientCost));
      assert.ok(!html.includes('class="offer-fee-row"'), "Name-only reports must not expose fee rows");
    } else {
      assert.ok(html.includes("Reel package"));
      // The November 9 pricing redesign presents Base fee + AF before the total.
      // Verify actual visible amounts, not the removed breakdown aria-label.
      assert.match(html, /<span>Base fee<\/span><b>1,333 <small>EGP<\/small>/);
      assert.match(html, /<span>AF 10%<\/span><b>133 <small>EGP<\/small>/);
      assert.match(html, /<span class="offer-price-label">Total incl\. AF<\/span><span class="offer-total">1,467<small>EGP<\/small>/);
      const hidden = buildQuotationHtml({...doc, hideCostAndFees:true});
      assert.ok(hidden.includes(Number(doc.rows[0].totalInvestment!.replace(/[^\d.-]/g, "")).toLocaleString("en-US", {maximumFractionDigits:0})));
      assert.ok(!hidden.includes('class="offer-fee-row"'), "Hidden fees must remove both the base and AF breakdown");
      assert.match(hidden, /<span class="offer-price-label">Total<\/span><span class="offer-total">1,467<small>EGP<\/small>/, "Hiding fees must retain the same inclusive total");
    }
    const selected = buildQuotationDocument(mockDetail({items:[mockItem(), mockItem({id:"item-2",creator_name:"Excluded Creator",handle:"@other"})]}), {template,itemIds:["item-1"]});
    assert.ok(!buildQuotationHtml(selected).includes("Excluded Creator"));
  }
}

// Single choices have no option label; alternative offers remain distinguishable.
{
  const item = mockItem({deliverables:[{platform:"instagram",type:"instagram_reel",quantity:1,type_lines:[{type:"instagram_reel",quantity:1},{type:"mirrored_tt",quantity:1}]}]});
  const doc = buildQuotationDocument(mockDetail({items:[item]}), {template:"creator-list"});
  assert.deepEqual(doc.rows[0].quotedPlatforms, ["instagram", "tiktok"]);
  doc.creatorGroups[0].platformMetrics = ["instagram","tiktok","facebook"].map(platform => ({platform,followers:"10K",engagement:"2%",views:"5K",profileUrl:null,avatarUrl:null}));
  const html = buildQuotationHtml(doc);
  assert.ok(html.includes('class="chips"'));
  assert.ok(html.includes('Total incl. AF'));
  assert.match(html, /<span>AF 10%<\/span><b>133 <small>EGP<\/small>/);
  assert.ok(!html.includes('>facebook<small>'));
  assert.ok(html.includes('alt="tiktok"'));
  assert.ok(!buildQuotationHtml({...doc,hideCostAndFees:true}).includes('class="offer-fee-row"'));
}

{
 const single=buildQuotationDocument(mockDetail(),{template:"creator-list"});
 assert.ok(buildQuotationHtml(single).includes("Single package offered"));
 const multiple=buildQuotationDocument(mockDetail({items:[mockItem(),mockItem({id:"alternative",option_number:2})]}),{template:"creator-list"});
 const html=buildQuotationHtml(multiple);
 assert.ok(html.includes("Option 1"));
 assert.ok(html.includes("Option 2"));
 const profiles=buildQuotationHtml({...multiple,template:"client-list-by-name"});
 assert.ok(!profiles.includes("Option 1"));
 assert.ok(!profiles.includes("Option 2"));
}

// List reports rank by the strongest linked platform, preserving prices and stable ties.
{
 const items = [
  { ...mockItem({id:'micro', creator_name:'Tier Micro',handle:'@tiermicro',followers:20000,service_description:'MICRO_DELIVERABLE'}), export_platforms:[{platform:'instagram',followers:20000}] },
  { ...mockItem({id:'mega', creator_name:'Tier Mega',handle:'@tiermega',followers:20000,service_description:'MEGA_DELIVERABLE'}), export_platforms:[{platform:'instagram',followers:20000},{platform:'tiktok',followers:1200000}] },
  { ...mockItem({id:'macro',creator_name:'Tier Macro',handle:'@tiermacro',followers:600000}), export_platforms:[{platform:'instagram',followers:600000}] },
  { ...mockItem({id:'mega2',creator_name:'Tier Second Mega',handle:'@tiermega2',followers:2000000}), export_platforms:[{platform:'instagram',followers:2000000}] },
 ];
 for (const template of ['creator-list','client-list-by-name'] as const) {
  const doc=buildQuotationDocument(mockDetail({items}),{template});
  assert.equal(doc.creatorGroups.find(g=>g.creator==='Tier Mega')?.highestPlatformTier,'Mega');
  const original=doc.creatorGroups.map(g=>g.creator);
  const html=buildQuotationHtml(doc);
  assert.ok(!html.includes('.cards{grid-template-columns:repeat(2,minmax(0,1fr))'));
  assert.ok(html.includes('zoom:calc(100vw / 1600px)'));
  assert.equal(doc.creatorGroups.find(g=>g.creator==='Tier Mega')?.highestPlatformFollowers,1200000);
  assert.ok(html.indexOf('Tier Second Mega') < html.indexOf('Tier Mega'));
  assert.ok(html.indexOf('Tier Second Mega') < html.indexOf('Tier Macro'));
  assert.ok(html.indexOf('Tier Macro') < html.indexOf('Tier Micro'));
  assert.deepEqual(doc.creatorGroups.map(g=>g.creator),original);
  if(template==='creator-list') {
   assert.ok(html.indexOf('MEGA_DELIVERABLE') > html.indexOf('Tier Mega'));
   assert.ok(html.indexOf('MEGA_DELIVERABLE') < html.indexOf('Tier Macro'));
   assert.ok(html.indexOf('MICRO_DELIVERABLE') > html.indexOf('Tier Micro'));
  }
 }
}


// Campaign title must survive brand/client projection in both list reports.
{
  for (const template of ["creator-list", "client-list-by-name"] as const) {
    const doc = buildQuotationDocument(mockDetail(), { template });
    doc.name = "Fresh CookerPro Puls X Washing Machine Influencers Campaign";
    doc.brandName = "Fresh";
    doc.clientName = "Fresh Electric & Home Appliances";
    const html = buildQuotationHtml(doc);
    assert.match(html, /<h1[^>]*>Fresh CookerPro Puls X Washing Machine Influencers Campaign<\/h1>/);
    assert.match(html, /<b[^>]*>Fresh CookerPro Puls X Washing Machine Influencers Campaign<\/b>/);
    assert.match(html, /Fresh Electric &amp; Home Appliances/);
    if (template === "client-list-by-name") { assert.match(html, /.cov .cov__client h1\{font-size:52px/); assert.match(html, /.ph__c b\{font-size:16px/); }
    else { assert.ok(html.includes("At a glance")); assert.ok(html.includes("data:font/woff2;base64,")); }
  }
}

// Saved presentation order overrides automatic report ranking in both client-safe lists.
{
 const items=[mockItem({id:"order-a1",unified_id:"a",creator_name:"Order Alpha",handle:"@orderalpha",followers:2000000,sort_order:0}), mockItem({id:"order-b1",unified_id:"b",creator_name:"Order Beta",handle:"@orderbeta",followers:10000,sort_order:1}), mockItem({id:"order-a2",unified_id:"a",creator_name:"Order Alpha",handle:"@orderalpha",followers:2000000,sort_order:2,option_number:2})];
 const detail=mockDetail({items});
 for(const template of ["creator-list","creator-list-additions","client-list-by-name"] as const){
   const original=buildQuotationDocument(detail,{template});
   const doc=buildQuotationDocument({...detail,creatorListOrder:["order-b1","order-a1","order-a2"]},{template});
   assert.deepEqual(doc.creatorGroups.map(g=>g.creator),["Order Beta","Order Alpha"]);
   assert.deepEqual(doc.creatorGroups[1].itemIds,["order-a1","order-a2"]);
   assert.deepEqual(doc.rows,original.rows,"Presentation ordering must not change line calculations or option numbering");
   const html=buildQuotationHtml(doc), autoHtml=buildQuotationHtml(original);
   assert.ok(html.indexOf("Order Beta")<html.indexOf("Order Alpha"),template+" respects custom order");
   assert.ok(autoHtml.indexOf("Order Alpha")<autoHtml.indexOf("Order Beta"),template+" keeps automatic fallback");
   const selected=buildQuotationDocument({...detail,creatorListOrder:["order-b1","order-a1","order-a2"]},{template,itemIds:["order-a2","order-b1"]});
   assert.deepEqual(selected.creatorGroups.map(g=>g.creator),["Order Beta","Order Alpha"]);
 }
}

{
  assert.equal(resolveQuotationTemplate("creator-list-additions"), "creator-list-additions");
  const detail=mockDetail({items:[mockItem(),mockItem({id:"option-two",option_number:2,service_description:"Additional stories"})]});
  const original=buildQuotationDocument(detail,{template:"creator-list"});
  const additions=buildQuotationDocument(detail,{template:"creator-list-additions"});
  assert.deepEqual(additions.rows,original.rows);
  assert.deepEqual(additions.creatorGroups,original.creatorGroups);
  assert.ok(buildQuotationHtml(additions).includes('>Additions</span>'));
  assert.ok(buildQuotationHtml(original).includes('>Option 2</span>'));
}

// Quotation template photos override every option's report portrait without mutating source rows or amounts.
{
  const photo = "data:image/webp;base64,UklGRg==";
  const item = mockItem({ unified_id: "template-photo-qa", profile_image_url: "https://example.com/original.jpg" });
  const detail = mockDetail({ items: [item, { ...item, id: "item-2", option_number: 2, sort_order: 1 }] });
  const before = structuredClone(detail);
  const original = buildQuotationDocument(detail, {template: "creator-list"});
  const customized = buildQuotationDocument({...detail, templateCreatorPhotos: {"u:template-photo-qa": photo}}, {template: "creator-list-additions"});
  assert.equal(customized.creatorGroups[0].avatarUrl, photo);
  assert.deepEqual(customized.creatorGroups[0].rows, original.creatorGroups[0].rows);
  assert.deepEqual(detail, before);
  assert.notEqual(buildQuotationDocument(detail).creatorGroups[0].avatarUrl, photo);
}

// Multiple service options must remain grouped and fully represented in every template.
{
  const items = Array.from({length: 7}, (_, i) => mockItem({
    id: `service-${i}`, unified_id: "one-creator", sort_order: i,
    option_number: i + 1, service_description: `Distinct service ${i + 1}`,
  }));
  for (const {id: template} of QUOTATION_TEMPLATE_OPTIONS) {
    const doc = buildQuotationDocument(mockDetail({items}), {template, audience: template === "creator-list-cost" ? "internal" : "client"});
    assert.equal(doc.creatorGroups.length, 1, template);
    assert.equal(doc.creatorGroups[0].rows.length, 7, template);
    const html = buildQuotationHtml(doc);
    if (["pitch", "pitch-lump-sum", "showcase", "showcase-lump-sum", "creator-list", "creator-list-additions"].includes(template)) {
      for (let n = 1; n <= 7; n++) assert.ok(html.includes(`Distinct service ${n}`), `${template} retains service ${n}`);
    }
    if (["pitch", "showcase"].includes(template)) assert.ok(html.includes("Service options continued"));
  }
}

// Both creator-list renderers must carry their Arabic font into offline PDF export.
{
  for (const template of ["creator-list", "client-list-by-name"] as const) {
    const doc = buildQuotationDocument(mockDetail({ items: [mockItem({ creator_name: "Dina Samir | دينا سمير" })] }), { template });
    const html = buildQuotationHtml(doc);
    assert.ok(html.includes("دينا سمير"));
    assert.ok(html.includes("data:font/ttf;base64,"), "Embed Arabic glyphs instead of relying on server fonts");
    assert.ok(html.includes("font-family:'Report Arabic',"));
  }
}

// Decorative social-profile alphabets render as ordinary letters in reports.
{
  for (const template of ["creator-list", "client-list-by-name"] as const) {
    const detail = mockDetail({ items: [mockItem({ creator_name: "𝐴𝑠𝑚𝑎𝑎ℎ𝑎𝑚𝑧𝑎☾𓁹" })] });
    const html = buildQuotationHtml(buildQuotationDocument(detail, { template }));
    assert.match(html, /<h2[^>]*>Asmaahamza<\/h2>/);
    assert.equal(detail.items[0].creator_name, "𝐴𝑠𝑚𝑎𝑎ℎ𝑎𝑚𝑧𝑎☾𓁹", "Report formatting must not alter profile data");
  }
}

// Package Creator List shares cards and scope, but exposes money only on the cover and closing page.
{
  assert.equal(resolveQuotationTemplate("creator-list-package"), "creator-list-package");
  assert.ok(QUOTATION_TEMPLATE_OPTIONS.some(option => option.id === "creator-list-package" && option.label === "Creator List Package"));
  const detail = mockDetail({items: [
    mockItem({id:"package-a", revenue:123456, revenue_egp:123456, af_pct:10, af_value:12345.6, af_value_egp:12345.6, service_description:"Package scope Alpha"}),
    mockItem({id:"package-b", unified_id:"another-creator", revenue:234567, revenue_egp:234567, af_pct:0, af_value:0, af_value_egp:0, service_description:"Package scope Beta"}),
  ]});
  const regular = buildQuotationDocument(detail, {template:"creator-list"});
  const packaged = buildQuotationDocument(detail, {template:"creator-list-package"});
  assert.deepEqual(packaged.rows, regular.rows);
  assert.equal(packaged.summary.grandTotal, regular.summary.grandTotal);
  const html = buildQuotationHtml(packaged);
  const pages = html.split(/<section class="page[^"]*">/).slice(1);
  assert.ok(pages.length >= 4);
  assert.equal((html.match(/class="package-total"/g) ?? []).length, 2);
  assert.ok(pages[0].includes('class="package-total"'));
  assert.ok(pages.at(-1)!.includes('class="package-total"'));
  assert.ok(pages.slice(1,-1).every(page => !page.includes('class="package-total"')));
  assert.ok(!html.includes('class="offer-price"'));
  assert.ok(!html.includes('class="offer-breakdown"'));
  assert.ok(!html.includes('123,456'));
  assert.ok(!html.includes('234,567'));
  assert.ok(html.includes("Package scope Alpha") && html.includes("Package scope Beta"));
  const selected = buildQuotationDocument(detail, {template:"creator-list-package",itemIds:["package-a"]});
  assert.equal(selected.summary.grandTotal, buildQuotationDocument(detail, {template:"creator-list",itemIds:["package-a"]}).summary.grandTotal);
  assert.notEqual(selected.summary.grandTotal, packaged.summary.grandTotal);
}

// Proposal alternatives retain independent totals and repeat overlapping creators.
{
  const detail = mockDetail({items:[mockItem({id:"option-a",unified_id:"alpha",creator_name:"Alpha $&",handle:"alpha"}),mockItem({id:"option-b",unified_id:"beta",creator_name:"Beta",handle:"beta",revenue:2000,revenue_egp:2000})]});
  const template = "creator-list-package";
  const proposalOptions = [{itemIds:["option-a","option-b"],recommended:true},{itemIds:["option-a"],recommended:false}];
  const doc=buildQuotationDocument(detail,{template,proposalOptions});
  assert.equal(doc.summary.creatorCount,2);
  assert.equal(doc.proposalOptions?.[0].document.summary.creatorCount,2);
  assert.equal(doc.proposalOptions?.[1].document.summary.creatorCount,1);
  assert.equal(doc.proposalOptions?.[1].document.summary.grandTotal,buildQuotationDocument(detail,{template,itemIds:["option-a"]}).summary.grandTotal);
  const html=buildQuotationHtml(doc);
  const pages=html.match(/<section class="page[^"]*">[\s\S]*?<\/section>/g)!;
  assert.ok(pages[1].includes("Compare your options"));
  assert.ok(pages[1].includes("Number of creators") && pages[1].includes("Total price"));
  assert.ok(html.includes("Alpha $&amp;"));
  assert.ok(html.includes('Option 1 <span class="proposal-badge"><svg class="proposal-star"'));
  assert.ok(!html.includes('Option 2 <span class="proposal-badge">'));
  assert.ok(!pages[0].includes(doc.summary.grandTotal));
  assert.ok(pages.every((page,index)=>page.includes(`${index+1} / ${pages.length}`)));
  assert.ok(!buildQuotationHtml(buildQuotationDocument(detail,{template})).includes("Compare your options"));
  const noPrice=buildQuotationHtml(buildQuotationDocument(detail,{template:"client-list-by-name",proposalOptions}));
  assert.ok(!noPrice.includes("<th>Total price</th>"));
  assert.throws(()=>buildQuotationDocument(detail,{template,proposalOptions:[{itemIds:["foreign"],recommended:false}]}));
  assert.throws(()=>buildQuotationDocument(detail,{template,proposalOptions:[{itemIds:[],recommended:false}]}));
}

// Comparison avatars and creator numbering follow the same saved order as cards.
{
  const detail=mockDetail({items:[mockItem({id:"ordered-a",unified_id:"a",creator_name:"Alpha",profile_image_url:"https://example.com/a.jpg"}),mockItem({id:"ordered-b",unified_id:"b",creator_name:"Beta",profile_image_url:"https://example.com/b.jpg"})]});
  const doc=buildQuotationDocument(detail,{template:"creator-list-package",proposalOptions:[{itemIds:["ordered-a","ordered-b"],recommended:false}]});
  doc.creatorListOrder=["ordered-b","ordered-a"];
  doc.proposalOptions![0].document.creatorListOrder=doc.creatorListOrder;
  const html=buildQuotationHtml(doc);
  const summary=html.match(/<section class="page proposal-summary">[\s\S]*?<\/section>/)![0];
  assert.ok(summary.indexOf("Beta")<summary.indexOf("Alpha"));
  assert.ok(summary.includes('width="28" height="28"'));
  assert.ok(summary.includes('class="proposal-creator-number">1</span>'));
}

// VAT presentation is opt-in and restricted to the package report, including selected lines.
{
  const item = mockItem({ revenue: 250000, revenue_egp: 250000, af_value: 37500, af_value_egp: 37500 });
  const detail = mockDetail({ showPackageVat: true, items: [item], total_revenue_egp: 2100000, total_af_egp: 315000 });
  const doc = buildQuotationDocument(detail, { template: "creator-list-package" });
  assert.equal(doc.summary.packageVatAmount, "338,100 EGP");
  assert.equal(doc.summary.packageTotalAfterVat, "2,753,100 EGP");
  const html = buildQuotationHtml(doc);
  assert.equal((html.match(/VAT amount \(14%\)/g) ?? []).length, 2);
  assert.equal((html.match(/Total after VAT/g) ?? []).length, 2);
  assert.ok(!buildQuotationHtml({ ...doc, showPackageVat: false }).includes("VAT amount (14%)"));
  assert.ok(!buildQuotationHtml({ ...doc, template: "creator-list" }).includes("VAT amount (14%)"));
  const selected = buildQuotationDocument(detail, { template: "creator-list-package", itemIds: [item.id] });
  assert.equal(selected.summary.packageVatAmount, "40,250 EGP");
  assert.equal(selected.summary.packageTotalAfterVat, "327,750 EGP");
}

// Saved original-currency preference applies to template prices, AF and mixed totals.
{
  const detail = mockDetail({ showOriginalCurrency: true, showPackageVat: true, items: [
    mockItem({ id: "usd-native", cost_currency: "USD", revenue: 6500, revenue_egp: 325000, af_value: 650, af_value_egp: 32500, fx_rate_to_egp: 50 }),
    mockItem({ id: "aed-native", influencer_id: "second", cost_currency: "AED", revenue: 4000, revenue_egp: 62000, af_value: 0, af_value_egp: 0, fx_rate_to_egp: 15.5 }),
  ] });
  const doc = buildQuotationDocument(detail, { template: "creator-list" });
  assert.equal(doc.rows[0].clientCost, "6,500 USD");
  assert.equal(doc.rows[0].af, "650 USD");
  assert.equal(doc.rows[0].totalInvestment, "7,150 USD");
  assert.equal(doc.summary.grandTotal, "4,000 AED · 7,150 USD");
  assert.equal(doc.summary.packageVatAmount, "560 AED · 1,001 USD");
  assert.equal(doc.summary.packageTotalAfterVat, "4,560 AED · 8,151 USD");
  const html = buildQuotationHtml(doc);
  assert.match(html, /<span>Base fee<\/span><b>6,500 <small>USD<\/small>/);
  assert.match(html, /<span>AF 10%<\/span><b>650 <small>USD<\/small>/);
  assert.ok(html.includes("7,150<small>USD</small>"), "Original-currency total includes the unchanged agency fee");
  assert.ok(html.includes("4,000<small>AED</small>"));
  assert.doesNotMatch(html, /325,000\s*<small>EGP<\/small>/);
  const off = buildQuotationDocument(detail, { showOriginalCurrency: false });
  assert.equal(off.rows[0].clientCost, "325,000 EGP");
}
// A creator can contribute a different quotation line to each proposal option.
{
  const detail = mockDetail({items:[
    mockItem({id:"same-creator-reel",unified_id:"same-creator",creator_name:"Same Creator",service_description:"Reel only",revenue:1000,revenue_egp:1000}),
    mockItem({id:"same-creator-story",unified_id:"same-creator",creator_name:"Same Creator",service_description:"Story only",revenue:2000,revenue_egp:2000}),
  ]});
  const doc = buildQuotationDocument(detail,{template:"creator-list-package",proposalOptions:[
    {itemIds:["same-creator-reel"],recommended:true},
    {itemIds:["same-creator-story"],recommended:false},
  ]});
  assert.equal(doc.summary.creatorCount,1);
  for (const [index,id] of ["same-creator-reel","same-creator-story"].entries()) {
    const option = doc.proposalOptions![index].document;
    assert.equal(option.summary.creatorCount,1);
    assert.deepEqual(option.creatorGroups.flatMap(group=>group.itemIds),[id]);
    assert.equal(option.summary.grandTotal,buildQuotationDocument(detail,{template:"creator-list-package",itemIds:[id]}).summary.grandTotal);
  }
  assert.notEqual(doc.proposalOptions![0].document.summary.grandTotal,doc.proposalOptions![1].document.summary.grandTotal);
}
{
  const item = mockItem({ commercial_input_mode: "cost_revenue", cost_currency: "AED", cost: 18800, revenue: 26200, af_pct: 0, af_value: 0, fx_rate_to_egp: 15.5, cost_egp: 291400, revenue_egp: 406100, af_value_egp: 0 });
  const detail = mockDetail({ currency: "USD", items: [item], total_cost_egp: 291400, total_revenue_egp: 406100, total_af_egp: 0 });
  const doc = buildQuotationDocument(detail, { showOriginalCurrency: false, displayFxRateToEgp: 58, directRates: { AED: 0.27229408, USD: 1, EGP: 1 / 58 } });
  assert.equal(doc.summary.grandTotal, "7,134 USD");
  assert.equal(doc.rows[0].clientCost, "7,134 USD");
}

// Rate card remains separate from proposal totals and includes every offer for selected creators.
{
  const detail = mockDetail({items:[
    mockItem({id:"rc-a1",unified_id:"alpha",creator_name:"Rate Alpha",handle:"alpha",option_number:1,revenue:1200,revenue_egp:1200}),
    mockItem({id:"rc-a2",unified_id:"alpha",creator_name:"Rate Alpha",handle:"alpha",option_number:2,revenue:3400,revenue_egp:3400}),
    mockItem({id:"rc-b",unified_id:"beta",creator_name:"Proposal Beta",handle:"beta"}),
  ]});
  const doc = buildQuotationDocument(detail,{template:"creator-list-package",proposalOptions:[
    {itemIds:["rc-b"],recommended:true},
    {kind:"rate_card",itemIds:["rc-a1"],recommended:false},
  ]});
  assert.equal(doc.proposalOptions![1].document.template,"creator-list");
  assert.equal(doc.proposalOptions![1].document.rows.length,2);
  assert.equal(doc.proposalOptions![0].document.rows.length,1);
  const html = buildQuotationHtml(doc);
  const pages=html.match(/<section class="page[^"]*">[\s\S]*?<\/section>/g)!;
  assert.ok(pages[1].includes("Option 1"));
  assert.ok(!pages[1].includes("Option 2"));
  assert.ok(!pages[1].includes("Rate Alpha"));
  const ratePages = pages.filter(page=>page.includes('<span class="ph__kind proposal-rate-heading">Rate card</span>'));
  assert.ok(ratePages.length > 0);
  assert.ok(ratePages.some(page=>page.includes("1,200") && page.includes("3,400")));
  assert.ok(ratePages.every(page=>!page.includes("Proposal Beta")));
  assert.ok(pages.at(-2)!.includes('<span class="ph__kind proposal-rate-heading">Rate card</span>'));
  assert.ok(!pages.at(-1)!.includes('<span class="ph__kind proposal-rate-heading">Rate card</span>'));
  const standalone=buildQuotationHtml(buildQuotationDocument(detail,{template:"creator-list",proposalOptions:[{kind:"rate_card",itemIds:["rc-a1"],recommended:false}]}));
  assert.ok(standalone.includes('<span class="ph__kind proposal-rate-heading">Rate card</span>'));
  assert.ok(!standalone.includes("Compare your options"));
}
// Comparison continuation includes every creator and only selected deliverables.
{
  const items = Array.from({length:19},(_,i)=>mockItem({id:`roster-${i}`,unified_id:`roster-${i}`,creator_name:`Roster Creator ${i}`,handle:`roster${i}`,deliverables:[{platform:"instagram",type:"instagram_reel",quantity:1}]}));
  const detail=mockDetail({items});
  const doc=buildQuotationDocument(detail,{template:"creator-list-package",proposalOptions:[{itemIds:items.map(item=>item.id),recommended:true}]});
  const html=buildQuotationHtml(doc);
  const summaryPages=html.match(/<section class="page proposal-summary">[\s\S]*?<\/section>/g)!;
  assert.ok(summaryPages.length >= 2);
  const combined=summaryPages.join("");
  for(let i=0;i<19;i++) assert.ok(combined.includes(`Roster Creator ${i}`));
  assert.ok(combined.includes("<th>Deliverables</th>"));
  assert.ok(!combined.includes("creators — see option pages"));
}
// Spreadsheet rate card has its own client-price sheet, with all creator options.
void (async () => {
  const {buildQuotationExcel} = await import("./quotation-excel");
  const {default: ExcelJS} = await import("exceljs");
  const detail=mockDetail({items:[
    mockItem({id:"sheet-a1",unified_id:"sheet-a",creator_name:"Sheet Alpha",option_number:1}),
    mockItem({id:"sheet-a2",unified_id:"sheet-a",creator_name:"Sheet Alpha",option_number:2}),
    mockItem({id:"sheet-b",unified_id:"sheet-b",creator_name:"Sheet Beta"}),
  ]});
  const buffer=await buildQuotationExcel(detail,{proposalOptions:[{kind:"rate_card",itemIds:["sheet-a1"],recommended:false}]});
  const workbook=new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as never);
  const sheet=workbook.getWorksheet("Rate card");
  assert.ok(sheet);
  const values=JSON.stringify(sheet.getSheetValues());
  assert.ok(values.includes("Sheet Alpha"));
  assert.ok(!values.includes("Sheet Beta"));
  assert.ok(values.includes("Option 1") && values.includes("Option 2"));
  assert.ok(!values.includes("Unit cost") && !values.includes("Gross profit"));
})().catch(error=>{console.error(error);process.exitCode=1;});
// Compact comparisons put four options together; hiding deliverables removes only that column.
{
  const detail=mockDetail({items:[mockItem({id:"compact-a",unified_id:"compact",creator_name:"Compact Creator",handle:"compact",deliverables:[{platform:"instagram",type:"instagram_reel",quantity:1}]})]});
  for (const count of [3,4]) {
    const proposalOptions=Array.from({length:count},()=>({itemIds:["compact-a"],recommended:false}));
    const html=buildQuotationHtml(buildQuotationDocument(detail,{template:"creator-list",proposalOptions}));
    const pages=html.match(/<section class="page proposal-summary">[\s\S]*?<\/section>/g)!;
    assert.equal(pages.length,1);
    assert.ok(pages[0].includes(`Option ${count}`));
    assert.ok(pages[0].includes("<th>Deliverables</th>"));
    assert.ok(pages[0].includes('<ul class="proposal-deliverables"><li>'));
    const hidden=buildQuotationHtml(buildQuotationDocument(detail,{template:"creator-list",proposalOptions:proposalOptions.map(option=>({...option,showDeliverables:false}))}));
    const comparison=hidden.match(/<section class="page proposal-summary">[\s\S]*?<\/section>/g)![0];
    assert.ok(!comparison.includes("<th>Deliverables</th>"));
    assert.ok(!comparison.includes('class="proposal-deliverables"'));
    assert.ok(comparison.includes("Compact Creator"));
  }
}
// Long comparisons reserve footer space, print totals once, and label section headers distinctly.
{
  const items=Array.from({length:24},(_,i)=>mockItem({id:`footer-${i}`,unified_id:`footer-${i}`,creator_name:`Creator ${i} with a longer display name`,handle:`creator${i}`,service_description:"1× IG Reel + 3× IG Story + 1× TT Video + Usage rights · 3 months",deliverables:[{platform:"instagram",type:"instagram_reel",quantity:1},{platform:"instagram",type:"instagram_story",quantity:3},{platform:"tiktok",type:"tiktok_video",quantity:1}],revenue:1000+i,revenue_egp:1000+i}));
  const detail=mockDetail({items});
  const proposalOptions=Array.from({length:4},(_,i)=>({itemIds:items.slice(0,24-i*3).map(item=>item.id),recommended:i===0}));
  const html=buildQuotationHtml(buildQuotationDocument(detail,{template:"creator-list",proposalOptions:[...proposalOptions,{kind:"rate_card",itemIds:items.map(item=>item.id),recommended:false}]}));
  const summaries=html.match(/<section class="page proposal-summary">[\s\S]*?<\/section>/g)!;
  assert.ok(summaries.length>1);
  assert.ok(summaries[0].includes("3× IG Story"));
  assert.equal((summaries.join("").match(/class="proposal-price"/g)||[]).length,1);
  assert.ok(summaries.at(-1)!.includes('class="proposal-price"'));
  assert.ok(summaries.slice(0,-1).every(page=>!page.includes('class="proposal-price"')));
  for(const item of items) assert.ok(summaries.join("").includes(item.creator_name!));
  assert.ok(html.includes('class="ph proposal-section-header"><span class="ph__kind proposal-option-heading">Option 1'));
  assert.ok(html.includes('class="ph proposal-section-header"><span class="ph__kind proposal-rate-heading">Rate card</span>'));
  if(process.env.QUOTATION_LAYOUT_PROOF) {
    const fs=require("node:fs");
    fs.writeFileSync(process.env.QUOTATION_LAYOUT_PROOF,html);
  }
}

for (const label of ["Additional Service", "Deliverables", null]) {
  const detail = mockDetail({items: [mockItem({option_number: 2, option_label: label})]});
  for (const audience of ["internal", "client"] as const) {
    const doc = buildQuotationDocument(detail, {audience});
    assert.equal(doc.rows[0].option, label ?? "Option 2");
    assert.equal(doc.creatorGroups[0].rows[0].option, label ?? "Option 2");
    const standard = buildQuotationDocument(mockDetail({items: [mockItem({option_number: 2})]}), {audience});
    assert.deepEqual(doc.summary, standard.summary, "Labels must not change totals");
  }
}
console.log("quotation-document.test.ts passed");

// A name-only alternative must not hide deliverables in the other proposal.
{
  const detail = mockDetail({items:[mockItem({id:"visible-scope",service_description:"Visible reel scope"}),mockItem({id:"hidden-scope",unified_id:"other",service_description:"Hidden story scope"})]});
  const doc = buildQuotationDocument(detail,{template:"creator-list",proposalOptions:[
    {itemIds:["visible-scope"],recommended:false},
    {itemIds:["hidden-scope"],recommended:false,showDeliverables:false},
  ]});
  const summary = buildQuotationHtml(doc).match(/<section class="page proposal-summary">[\s\S]*?<\/section>/)![0];
  assert.ok(summary.includes("Visible reel scope"));
  assert.ok(!summary.includes("Hidden story scope"));
  assert.ok(summary.includes('data-deliverables="true"'));
  assert.ok(summary.includes('data-deliverables="false"'));
}

// Each package/offer owns its scope; template metadata must not repeat selected deliverables.
{
  const scope = '1× IG Reel + 1× IG Story';
  for (const { id: template } of QUOTATION_TEMPLATE_OPTIONS) {
    for (const custom of [false, true]) {
      const items = ['one', 'two'].map((id, index) => mockItem({
        id, influencer_id: id, creator_name: `Creator ${id}`, handle: `@${id}`,
        collapse_group_id: 'shared-scope', sort_order: index,
        service_description: custom ? '1× IG Reel\nPublish 15 Dec; no usage rights' : `Deliverables · ${scope}`,
        deliverables: [{ platform: 'instagram', type: 'instagram_reel', quantity: 1 }, { platform: 'instagram', type: 'instagram_story', quantity: 1 }],
      }));
      const doc = buildQuotationDocument(mockDetail({ items }), { template, audience: template === 'creator-list-cost' ? 'internal' : 'client' });
      const html = buildQuotationHtml(doc);
      assert.ok(html.length > 0, template);
      const packages = [...html.matchAll(/<article class="collap-package-card[\s\S]*?<\/article>/g)].map(match => match[0]);
      if (['detailed','lump-sum','pitch','pitch-lump-sum','showcase','showcase-lump-sum'].includes(template)) assert.equal(packages.length, 1, template);
      for (const card of packages) {
        assert.equal(card.split('1× IG Reel').length - 1, 1, `${template}: repeated reel`);
        assert.equal(card.split('1× IG Story').length - 1, 1, `${template}: missing/repeated story`);
        if (custom) assert.ok(card.includes('Publish 15 Dec; no usage rights'), `${template}: lost terms`);
        else assert.ok(!card.includes('>Deliverables</span>'), `${template}: empty scope heading`);
      }
    }
  }
}
