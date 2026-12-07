import React from 'react';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { PostingErrorHelp, postingErrorGuidance } from './PostingErrorHelp';

const render = (error: string, posted = false, journal: string | null = null) => renderToStaticMarkup(<PostingErrorHelp error={error} posted={posted} company="company" journal={journal} />);

test('VAT account failure offers exact setup and real links, without a nonexistent JV', () => {
  const error = 'Select an active Asset Control account (141001).';
  assert.equal(postingErrorGuidance(error, false).title, 'Input VAT account needs setup');
  const html = render(error);
  assert.match(html, /Supplier \/ creator/);
  assert.match(html, /Debit balance/);
  assert.match(html, /#mapping/);
  assert.match(html, /#chart/);
  assert.match(html, /Keep accounts with existing entries unchanged/);
  assert.doesNotMatch(html, /linked JV|Why blocked/);
});

test('other accounts are not incorrectly diagnosed as input VAT', () => {
  const guidance = postingErrorGuidance('Select an active Liability Control account (211001).', false);
  assert.equal(guidance.title, 'Account 211001 needs setup');
  assert.doesNotMatch(guidance.steps.join(' '), /Input VAT/);
});

test('released recognition keeps correction and payment safeguards concise', () => {
  const html = render('Revenue prebilling has already been released', true, 'journal');
  assert.match(html, /Receive supplier invoice/);
  assert.match(html, /Existing payment allocations are retained/);
  assert.match(html, /#costs/);
  assert.match(html, /journal=journal#journals/);
  assert.match(html, /same JV numbers are retained/);
});

test('locked periods have specific guidance, unknown errors do not invent a remedy', () => {
  assert.match(render('Period is locked', true), /reopen the document/);
  const html = render('Unexpected service error');
  assert.match(html, /No specific correction is available/);
  assert.match(html, /Unexpected service error/);
  assert.doesNotMatch(html, /linked JV|#mapping|#costs/);
});
