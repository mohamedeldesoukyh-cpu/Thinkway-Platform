import React from 'react';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { PostingErrorHelp } from './PostingErrorHelp';

test('released client revenue directs creator VAT to existing costs without unposting or paying again', () => {
  const html = renderToStaticMarkup(<PostingErrorHelp error="Revenue prebilling has already been released. Review its recognition journals before correcting the invoice" posted company="company" journal="journal" />);
  assert.match(html, /<details/);
  assert.match(html, /Receive supplier invoice/);
  assert.match(html, /Existing payment allocations are retained/);
  assert.match(html, /#costs/);
  assert.match(html, /journal=journal#journals/);
  assert.match(html, /same JV numbers are retained/);
  assert.match(html, /Revise supplier invoice/);
  assert.doesNotMatch(html, /cannot unpost a released prebilling entry/);
});

test('unknown failures preserve generic review guidance rather than inventing a VAT cause', () => {
  const html = renderToStaticMarkup(<PostingErrorHelp error="Period is locked" posted company="company" journal={null} />);
  assert.doesNotMatch(html, /#costs|revenue-recognition/);
  assert.match(html, /specific restriction/);
  assert.match(html, /Browse to refresh/);
});
