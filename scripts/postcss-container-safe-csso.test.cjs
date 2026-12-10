const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const postcss = require('postcss');
const minify = require('./postcss-container-safe-csso.cjs');

test('preserves distinct and nested container conditions through production minification', async () => {
  const input = '@container header (min-width: 1200px){.a{color:red}} @container header (width < 600px){.a{color:blue}@container (height > 100px){.b{margin:0px}}}';
  const output = await postcss([minify()]).process(input, { from: undefined });
  const conditions = [];
  output.root.walkAtRules('container', rule => conditions.push(rule.params));
  assert.deepEqual(conditions, ['header (min-width: 1200px)', 'header (width < 600px)', '(height > 100px)']);
  assert.doesNotMatch(output.css, /thinkway-container-query/);
  assert.match(output.css, /margin:0/);
});

test('preserves native nested selector scope for the final minifier', async () => {
  const input = '.workspace { & .row {color:red} &[dir="rtl"] {text-align:right} @container page (width < 900px) { & .row {display:grid} } }';
  const output = await postcss([minify()]).process(input, { from: undefined });
  assert.equal(output.css, input);
});

for (const file of ['app/quotation-workspace-design.css', 'app/styles/responsive.css', 'features/campaigns/components/campaign-commercial-header.module.css', 'app/styles/shortlist-redesign.css', 'app/styles/shortlists-list.css']) {
  test(`minifies real responsive stylesheet: ${file}`, async () => {
    const input = fs.readFileSync(file, 'utf8');
    const output = await postcss([minify()]).process(input, { from: file });
    const before = [], after = [];
    postcss.parse(input).walkAtRules('container', rule => before.push(rule.params));
    output.root.walkAtRules('container', rule => after.push(rule.params));
    assert.deepEqual(after, before);
  });
}
