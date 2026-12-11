import assert from "node:assert/strict";
import test from "node:test";

import { computeCompletenessBreakdown } from "./completeness";

test("computeCompletenessBreakdown flags missing bank and identity document", () => {
  const result = computeCompletenessBreakdown({
    influencer: {
      display_name: "Ada",
      email: "ada@example.com",
      phone: null,
      country_code: "AE",
      legal_name: "Ada Lovelace",
      rate_card: { base_rate: 1000, currency: "USD" },
      payment_details: {},
      payment_terms: "net_30",
      vat_registered: false,
      tax_registration_number: null,
      contract_status: "none",
    },
    platformCount: 1,
    documentTypes: [],
    bankAccountCount: 0,
    verifiedDefaultBank: false,
  });

  assert.ok(result.overall < 100);
  assert.ok(result.missing.some((m) => m.code === "national_id"));
  assert.ok(result.missing.some((m) => m.code === "bank"));
  assert.equal(result.dimensions.identity > 0, true);
});

test("computeCompletenessBreakdown client compliance missing docs", () => {
  const result = computeCompletenessBreakdown({
    influencer: {
      display_name: "Ada",
      email: "a@b.c",
      phone: null,
      country_code: "AE",
      legal_name: null,
      rate_card: { base_rate: 1 },
      payment_details: { iban: "AE00" },
      payment_terms: "net_15",
      vat_registered: false,
      tax_registration_number: null,
      contract_status: null,
    },
    platformCount: 1,
    documentTypes: ["passport"],
    bankAccountCount: 1,
    verifiedDefaultBank: true,
    clientRequiredDocTypes: ["trade_licence", "passport"],
  });

  assert.ok(result.missing.some((m) => m.code === "client_trade_licence"));
  assert.ok(result.dimensions.client_compliance < 100);
});

test("saved trade registration raises legal completeness without becoming personal contact data", () => {
  const influencer = { display_name: "Creator", email: null, phone: null, country_code: "AE", legal_name: null, rate_card: null, payment_details: null, payment_terms: null, vat_registered: true, tax_registration_number: null, contract_status: null };
  const base = { influencer, platformCount: 1, documentTypes: ["trade_license", "tax_document"] };
  const before = computeCompletenessBreakdown(base);
  const after = computeCompletenessBreakdown({ ...base, influencer: { ...influencer, metadata: { legal_document_type: "trade_license", trade_license: "123", legal_address_line1: "Registered office", vat_number: "VAT-1", has_management_agency: false, agency_email: "agency@example.com", agency_phone: "123" } } });
  assert.ok(after.overall > before.overall);
  assert.equal(after.dimensions.legal, 83);
  assert.ok(after.missing.some(item => item.code === "contact"));
  assert.ok(after.missing.some(item => item.code === "signed_contract"));
  assert.ok(!after.missing.some(item => ["passport", "national_id", "trade_license", "legal_registration", "legal_address", "vat_number"].includes(item.code)));
  const noUploads = computeCompletenessBreakdown({ ...base, documentTypes: [], influencer: { ...influencer, metadata: { legal_document_type: "trade_license", trade_license: "123" } } });
  assert.ok(noUploads.missing.some(item => item.code === "trade_license"));
});

test("managed completeness uses company legal/contact data without changing personal data", () => {
  const influencer = { display_name: "Creator", email: null, phone: null, country_code: "AE", legal_name: null, rate_card: null, payment_details: null, payment_terms: null, vat_registered: true, tax_registration_number: null, contract_status: null,
    metadata: {has_management_agency: true, agency_email: "company@example.test", agency_registration_number: "CR-1", agency_address: "Company office", agency_tax_number: "VAT-1"} };
  const result = computeCompletenessBreakdown({influencer, platformCount: 1, documentTypes: ["agency_trade_license", "agency_tax_card"]});
  assert.equal(result.dimensions.identity, 100);
  assert.equal(result.dimensions.legal, 83);
  assert.equal(influencer.email, null);
  assert.equal(influencer.legal_name, null);
  const missing = computeCompletenessBreakdown({influencer: {...influencer, metadata: {has_management_agency: true}}, platformCount: 1, documentTypes: []});
  assert.ok(missing.missing.some(item => item.code === "agency_contact"));
  assert.ok(missing.missing.some(item => item.code === "agency_registration"));
  assert.ok(missing.missing.some(item => item.code === "agency_address"));
  const personalDocs = computeCompletenessBreakdown({influencer, platformCount: 1, documentTypes: ["trade_license", "tax_card"]});
  assert.ok(personalDocs.missing.some(item => item.code === "trade_license"));
  assert.ok(personalDocs.missing.some(item => item.code === "tax_document"));
});

test("complete saved personal profile reaches 100 and bank verification remains separate", () => {
  const input = { influencer: { display_name: "Complete", email: "saved@example.test", phone: null, country_code: null, country_codes: ["EG"], legal_name: "Complete Creator", rate_card: {base_rate: 100}, payment_details: null, payment_terms: "net_30", vat_registered: true, tax_registration_number: null, contract_status: null, metadata: {legal_document_type: "trade_license", trade_license: "CR", legal_address_line1: "Office", vat_number: "VAT"}}, platformCount: 1, documentTypes: ["trade_license", "tax_card", "signed_contract"], bankAccountCount: 1, verifiedDefaultBank: true };
  const complete = computeCompletenessBreakdown(input);
  assert.equal(complete.overall, 100);
  assert.deepEqual(complete.missing, []);
  const unverified = computeCompletenessBreakdown({...input, verifiedDefaultBank:false});
  assert.deepEqual(unverified.missing.map(item => item.code), ["bank_verified"]);
});
