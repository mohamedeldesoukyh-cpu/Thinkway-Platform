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

for (const file of ['app/quotation-workspace-design.css', 'app/styles/responsive.css', 'features/campaigns/components/campaign-commercial-header.module.css']) {
  test(`minifies real responsive stylesheet: ${file}`, async () => {
    const input = fs.readFileSync(file, 'utf8');
    const output = await postcss([minify()]).process(input, { from: file });
    const before = [], after = [];
    postcss.parse(input).walkAtRules('container', rule => before.push(rule.params));
    output.root.walkAtRules('container', rule => after.push(rule.params));
    assert.deepEqual(after, before);
  });
}

test('compacts only private utilities and preserves registration and references', async () => {
  const input = '@property --tw-gradient-from{syntax:"<color>";inherits:false;initial-value:transparent}.hero{--tw-gradient-from:red;--tw-brand:red;background:var(--tw-gradient-from)}';
  const output = await postcss([minify()]).process(input, { from: 'app/globals.css' });
  const name = output.root.nodes[0].params;
  assert.match(name, /^--_/);
  assert.ok(output.css.includes(name + ':red'));
  assert.ok(output.css.includes('var(' + name + ')'));
  assert.ok(output.css.includes('--tw-brand:red'));
  assert.doesNotMatch(output.css, /--tw-gradient-from/);
});

test('shortens registered scope classes without matching longer class names', async () => {
  const result = await postcss([minify({ scopeAliases: { 'discovery-suite': 'ds' } })])
    .process('.discovery-suite .entry{color:red}.discovery-suite-details{color:blue}', { from: undefined });
  assert.match(result.css, /[.]ds [.]entry/);
  assert.match(result.css, /[.]discovery-suite-details/);
});

test('every compacted workspace scope retains both the public class and its CSS alias', () => {
  const ts = require('typescript');
  const path = require('node:path');
  const aliases = { 'thinkway-campaign-workspace': 'tcw', 'thinkway-platform-v6': 'tpv', 'home-dashboard-suite': 'hds', 'tw-billing-v3': 'tb3' };
  const seen = new Set();
  const failures = [];
  function scan(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) { scan(file); continue; }
      if (!file.endsWith('.tsx') || file.includes('.test.')) continue;
      const source = fs.readFileSync(file, 'utf8');
      if (!Object.keys(aliases).some(scope => source.includes(scope))) continue;
      const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      function visit(node) {
        if (ts.isStringLiteralLike(node)) {
          const tokens = node.text.split(/\s+/);
          for (const [scope, alias] of Object.entries(aliases)) if (tokens.includes(scope)) {
            seen.add(scope);
            if (!tokens.includes(alias)) failures.push(`${file}: ${scope} needs ${alias}`);
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(tree);
    }
  }
  for (const root of ['app', 'components', 'features']) scan(root);
  assert.deepEqual(failures, []);
  assert.equal(seen.size, Object.keys(aliases).length);
});
