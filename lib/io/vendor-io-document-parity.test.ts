/**
 * Document parity — HTML vs PDF legal terms for Vendor IO.
 * Run via: npm run test:vendor-io-terms
 */
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PDFDocument, PDFArray, PDFName, PDFNumber } from "pdf-lib";

import {
  renderTermsListHtml,
  serializeTermsText,
  termsAreEqual,
  type ClientIoTerm,
} from "./client-io-terms";
import {
  extractTermsFromVendorIoHtml,
  pdfContainsTermsInOrder,
} from "./extract-vendor-io-terms";
import { renderVendorIoHtml } from "./vendor-io-template-render";
import { INSERTION_ORDER_PDF_OPTIONS, renderHtmlToPdf } from "./vendor-io-pdf";
import { extractPdfText } from "@/lib/discovery-import/parsers/pdf-text";
import { VENDOR_IO_DEFAULT_TERMS } from "./vendor-io-default-terms";
import { applyVendorIoComplianceCountry } from "./vendor-io-country";
import type { VendorIoDocumentData } from "./vendor-io-document-types";

function fixtureData(terms: ClientIoTerm[]): VendorIoDocumentData {
  return {
    vendorIoId: "00000000-0000-4000-8000-000000000001",
    documentNumber: "VIO-2026-PARITY",
    revisionNumber: 0,
    issuedAt: "2026-07-27T12:00:00.000Z",
    issuedCountry: "Egypt",
    currencyCode: "EGP",
    status: "draft",
    amount: 1000,
    usageRights: "30 days from first publication",
    boostingTerms: "1 × Boosting · TikTok",
    terms,
    influencer: {
      id: "00000000-0000-4000-8000-000000000002",
      displayName: "Parity Vendor",
      legalName: "Parity Vendor LLC",
      email: "parity@example.com",
      phone: null,
      nationality: null,
      address: null,
      nationalId: null,
      categories: [],
      countryCode: "EG",
      languages: [],
      paymentDetails: { payment_schedule: "50% advance, 50% on completion" },
    },
    campaign: {
      id: "00000000-0000-4000-8000-000000000003",
      documentNumber: "TW-2026-0001",
      name: "Parity Campaign",
      startDate: "2026-07-01",
      endDate: "2026-07-31",
      clientName: "Parity Client",
      brandName: "Parity Brand",
      channels: "Instagram",
      usagePeriod: "30 days from first publication",
    },
    influencerMetrics: {
      handle: "@parity",
      platforms: "Instagram",
      followerCount: "10K",
      niche: "—",
      audience: "—",
      engagementRate: "—",
    },
    deliverables: [
      {
        platform: "instagram",
        deliverableType: "Reel",
        quantity: 1,
        handle: "@parity",
        scheduledDates: "Jul 2026",
        unitCost: 1000,
        totalCost: 1000,
      },
    ],
    pricing: {
      contentCreationFee: 1000,
      usageRightsFee: 0,
      vatAmount: 0,
      vatPercent: 0,
      totalDue: 1000,
    },
    assignmentLineNames: ["Line A"],
    assignmentDocumentNumbers: ["TW-2026-0001-A"],
  };
}

const SCENARIOS: Array<{ name: string; terms: ClientIoTerm[] }> = [
  {
    name: "Long custom scope",
    terms: [{ ...VENDOR_IO_DEFAULT_TERMS[0]!, body: [
      "The Influencer shall deliver the agreed content subject to the following custom production schedule.",
      "(a) Submit the script within one (1) day of receiving the brief.",
      "(b) Share the first video draft within three (3) days of script approval.",
      "(c) The Agency shall provide feedback within three (3) days of receiving the draft.",
      "(d) Include one (1) concept revision and three (3) rounds of editing adjustments without changing the concept.",
      "(e) Deliver the final video within two (2) days of receiving final feedback.",
      "(f) Coordinate publication using audience insights and optimal posting time, subject to prior written approval.",
      "These deadlines and revision allowances replace conflicting standard provisions for this IO only.",
    ].join("\n\n") }, ...VENDOR_IO_DEFAULT_TERMS.slice(1)],
  },
  { name: "Platform Default", terms: VENDOR_IO_DEFAULT_TERMS },
  { name: "UAE Default", terms: applyVendorIoComplianceCountry(VENDOR_IO_DEFAULT_TERMS, "AE") },
  {
    name: "Vendor Default",
    terms: [
      { title: "Vendor exclusivity.", body: "Vendor-specific exclusivity clause for parity." },
      { title: "Vendor payment.", body: "Payment follows vendor default net terms." },
    ],
  },
  {
    name: "IO Override",
    terms: [
      { title: "Deal override only.", body: "This override must appear in HTML and PDF identically." },
    ],
  },
];

async function assertHtmlPdfParity(name: string, terms: ClientIoTerm[]) {
  const html = renderVendorIoHtml(fixtureData(terms));
  assert.doesNotMatch(html, /Parity Client|Parity Campaign/);
  assert.match(html, /Parity Brand/);
  const fromHtml = extractTermsFromVendorIoHtml(html);

  assert.ok(fromHtml.length > 0, `${name}: HTML must contain terms-list`);
  assert.ok(
    termsAreEqual(fromHtml, terms),
    `${name}: HTML extracted terms must match source (titles/order/bodies)`
  );

  // Numbering 1..N present in HTML fragment
  const listHtml = renderTermsListHtml(terms);
  for (let i = 0; i < terms.length; i++) {
    assert.ok(listHtml.includes(`class="tnum">${i + 1}</span>`), `${name}: missing number ${i + 1}`);
  }

  const pdfResult = await renderHtmlToPdf(html, INSERTION_ORDER_PDF_OPTIONS);
  assert.equal(pdfResult.ok, true, `${name}: PDF render failed (${pdfResult.ok ? "" : pdfResult.error})`);
  if (!pdfResult.ok) return;
  const pdfDocument = await PDFDocument.load(pdfResult.buffer);
  for (const page of pdfDocument.getPages()) {
    assert.ok(Math.abs(page.getWidth() - 595.28) < 1, "A4 width");
    assert.ok(Math.abs(page.getHeight() - 841.89) < 1, "A4 height");
  }
  const openAction = pdfDocument.catalog.lookup(PDFName.of("OpenAction"), PDFArray);
  assert.equal(openAction.lookup(1, PDFName).toString(), "/XYZ");
  assert.equal(openAction.lookup(4, PDFNumber).asNumber(), 1, "IO opens at 100%");

  const pdfText = await extractPdfText(pdfResult.buffer);
  const outputDir = process.env.VENDOR_IO_PARITY_OUTPUT_DIR;
  if (outputDir) {
    mkdirSync(outputDir, { recursive: true });
    const base = name.toLowerCase().replace(/\s+/g, "-");
    writeFileSync(join(outputDir, `${base}.pdf`), pdfResult.buffer);
    writeFileSync(join(outputDir, `${base}.html`), html);
    writeFileSync(join(outputDir, `${base}.txt`), pdfText);
  }
  const normalizedPdfText = pdfText.replace(/\s+/g, " ");
  assert.ok(normalizedPdfText.includes("30 days from first publication"), "Usage period missing from PDF");
  assert.ok(normalizedPdfText.includes("Boosting") && normalizedPdfText.includes("TikTok"), "Boosting missing from PDF");
  assert.ok(normalizedPdfText.includes("50% advance, 50% on completion"), "Payment schedule missing from PDF");
  assert.ok(
    pdfContainsTermsInOrder(pdfText, terms),
    `${name}: PDF text missing terms in order (legal wording drift)`
  );

  console.log(`PASS  Document parity HTML=PDF — ${name} (${terms.length} clauses)`);
}

async function main() {
  // Snapshot identity for structured JSON used at create/override layers
  const serialized = serializeTermsText(VENDOR_IO_DEFAULT_TERMS);
  assert.ok(serialized.includes("title"));

  for (const scenario of SCENARIOS) {
    await assertHtmlPdfParity(scenario.name, scenario.terms);
  }

  console.log("vendor-io-document-parity.test.ts: ok");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
