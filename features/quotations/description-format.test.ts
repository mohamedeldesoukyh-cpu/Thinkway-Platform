import assert from 'node:assert/strict';
import { test } from 'node:test';
import { descriptionHtml, descriptionPlainText, descriptionSlice } from '@/lib/quotations/service-description-format';
import { descriptionLimitError } from './description-limits';
import { DescriptionHistory } from './description-history';
import { descriptionList } from './description-lists';
import { withDescriptionFonts } from '@/lib/quotations/description-font-assets';

test('reports embed only the selected font families for offline PDF rendering', () => {
  const plain = '<html><head></head><body>Farm</body></html>';
  assert.equal(withDescriptionFonts(plain), plain);
  const styled = withDescriptionFonts(plain.replace('Farm', descriptionHtml('[font=georgia]Farm[/font]')));
  assert.match(styled, /data-description-fonts/);
  assert.match(styled, /data:font\/ttf;base64,/);
  assert.match(styled, /font-family: 'Gelasio'/);
  assert.ok(!styled.includes("font-family: 'Arimo'"));
});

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

test('font and color survive preview rendering and slicing without allowing arbitrary CSS', () => {
  const value='[font=georgia][color=#a3005f][b]Farm[/b]\nFactory[/color][/font]';
  assert.equal(descriptionPlainText(value), 'Farm\nFactory');
  assert.match(descriptionHtml(value), /font-family:Gelasio;color:#a3005f/);
  assert.match(descriptionHtml(descriptionSlice(value,5,12)), /font-family:Gelasio;color:#a3005f/);
  assert.ok(!descriptionHtml('[color=red;background:url(x)]Text[/color]').includes('style='));
});

test('numbering and bullets affect selected lines only and retain text styles', () => {
  const markup='Before\n[b]Farm[/b]\nFactory\nAfter';
  const state={markup,value:descriptionPlainText(markup),start:7,end:19};
  const numbered=descriptionList(state,true);
  assert.equal(numbered.value,'Before\n1. Farm\n2. Factory\nAfter');
  assert.match(numbered.markup!,/\[b\]Farm\[\/b\]/);
  const bullets=descriptionList(numbered,false);
  assert.equal(bullets.value,'Before\n• Farm\n• Factory\nAfter');
  assert.equal(descriptionList(bullets,false).value,state.value);
});
