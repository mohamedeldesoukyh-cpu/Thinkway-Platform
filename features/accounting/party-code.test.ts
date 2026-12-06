import assert from 'node:assert/strict';
import { test } from 'node:test';
import { partyCode, accountingDocumentText } from './party-code';

test('scraped creator titles display only the name while preserving the campaign and stored text', () => {
  const raw='Proposed internal cost / TW-2026-0004-E / Coach Ghofran foad (@coach_ghofran) • Instagram photos and videos / TUNA DOLPHIN – DELTA CAMPAIGN';
  assert.equal(accountingDocumentText(raw),'Proposed internal cost / Camp#26-4-E / Coach Ghofran foad / TUNA DOLPHIN – DELTA CAMPAIGN');
  assert.equal(partyCode('211052 · Coach Ghofran foad (@coach_ghofran) • Instagram photos and videos'),'211052 · Coach Ghofran foad');
  assert.ok(raw.includes('Instagram photos and videos'));
  assert.equal(accountingDocumentText('Instagram photos and videos production / Campaign'),'Instagram photos and videos production / Campaign');
});

test('Accounting omits party prefixes while preserving the code and name', () => {
  assert.equal(partyCode('CLT-000001'), '1');
  assert.equal(partyCode('INF-008286 · Vendor name'), '8286 · Vendor name');
  assert.equal(partyCode('VND-123'), '123');
  assert.equal(partyCode('VEN-123'), '123');
  assert.equal(partyCode('CLI-000001'), '1');
  assert.equal(partyCode('CLT-12345678901234567890'), '12345678901234567890');
  for (const value of ['121001', 'INV-2026-0001', 'CLT-CUSTOM-1', 'INF-Company name']) assert.equal(partyCode(value), value);
  assert.equal(partyCode(null), '');
});

test('unpadded numeric codes preserve arbitrary precision and zero',()=>{assert.equal(partyCode('000003'),'3');assert.equal(partyCode('000000'),'0');assert.equal(partyCode('00012345678901234567890'),'12345678901234567890');});

test('accounting descriptions omit quotation options and show platform codes', () => {
  assert.equal(accountingDocumentText('TW-2026-0007-E — Creator · Option 1 · Instagram instagram_reel #1'), 'Camp#26-7-E — Creator · IG Reel #1');
  assert.equal(accountingDocumentText('Creator · Option 2 · TikTok mirrored_tt #1'), 'Creator · TT Mirrored #1');
  assert.equal(accountingDocumentText('Facebook video / YouTube shorts'), 'FB Video / YT Shorts');
  assert.equal(partyCode('211052 · Agency — Option 1'), '211052 · Agency — Option 1');
});
