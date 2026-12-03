import assert from 'node:assert/strict';
import { test } from 'node:test';
import { descriptionHtml, descriptionPlainText, descriptionSlice } from '@/lib/quotations/service-description-format';
import { descriptionLimitError } from './description-limits';
import { DescriptionHistory } from './description-history';

test('restricted formatting escapes HTML and keeps multiline styles', () => {
  assert.equal(descriptionHtml('[b]Farm[/b]\n[i][u]<script>[/u][/i]'), '<strong>Farm</strong><br><u><em>&lt;script&gt;</em></u>');
  assert.equal(descriptionPlainText('[b]Farm[/b]\n[i]Factory[/i]'), 'Farm\nFactory');
  assert.equal(descriptionPlainText(descriptionSlice('[b]Farm factory[/b]', 5, 12)), 'factory');
  assert.match(descriptionHtml(descriptionSlice('[b]Farm factory[/b]', 5, 12)), /<strong>factory<\/strong>/);
});

test('limits count visible characters and explicit lines, not style markers', () => {
  assert.equal(descriptionLimitError(`[b]${'W'.repeat(400)}[/b]`), null);
  assert.ok(descriptionLimitError('W'.repeat(401)));
  assert.equal(descriptionLimitError(Array(6).fill('Line').join('\n')), null);
  assert.ok(descriptionLimitError(Array(7).fill('Line').join('\n')));
});

test('format-only edits undo and redo without changing text', () => {
  const history = new DescriptionHistory();
  const plain = {value:'Farm', markup:'Farm',start:0,end:4};
  const bold = {...plain,markup:'[b]Farm[/b]'};
  history.record(plain,bold,'bold');
  assert.deepEqual(history.step(bold),plain);
  assert.deepEqual(history.step(plain,true),bold);
});
