import assert from 'node:assert/strict';
import test from 'node:test';
import { boostingFromDeliverables, boostingText, usageRightsText } from './vendor-io-scope-terms';
import { vendorIoCampaignTermsPatch, vendorIoCampaignTermsSchema } from './vendor-io-campaign-terms';

test('usage defaults do not replace explicitly entered terms', () => {
  assert.equal(usageRightsText(null), 'No usage rights');
  assert.equal(usageRightsText('  '), 'No usage rights');
  assert.equal(usageRightsText('30 days'), '30 days');
});
test('boosting derives only recorded boosting deliverables and explicit overrides take precedence', () => {
  const rows = [{deliverable_type:'instagram_reel',platform:'instagram',quantity:1}, {deliverable_type:'boosting',platform:'tiktok',quantity:2}];
  assert.equal(boostingFromDeliverables([]), 'No boosting');
  assert.equal(boostingFromDeliverables(rows.slice(0,1)), 'No boosting');
  assert.equal(boostingFromDeliverables(rows), '2 × Boosting · TikTok');
  assert.equal(boostingText('No boosting', rows), 'No boosting');
  assert.equal(boostingText(null, rows), '2 × Boosting · TikTok');
  assert.equal(boostingText('Custom agreed scope', rows), 'Custom agreed scope');
});
test('reset stores NULL; older clients do not overwrite custom boosting', () => {
  const input = {id:'00000000-0000-4000-8000-000000000001',campaign_header_id:'00000000-0000-4000-8000-000000000002',updated_at:'2026-12-06T00:00:00Z',usage_rights:'No usage rights',special_payment_terms:'Net 30',compliance_country_code:''};
  assert.equal(vendorIoCampaignTermsPatch(vendorIoCampaignTermsSchema.parse({...input,boosting_terms:''}),'actor').boosting_terms,null);
  assert.equal(Object.hasOwn(vendorIoCampaignTermsPatch(vendorIoCampaignTermsSchema.parse(input),'actor'),'boosting_terms'),false);
});
