/* eslint-disable @typescript-eslint/no-require-imports -- Build regression check. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const postcss = require('postcss');
const { execFileSync } = require('node:child_process');
const fixture = require('./tests/reports-css-footprint.json');

// Scope shortening must not change any retained finance declaration or selector.
const root = postcss.parse(fs.readFileSync('app/styles/finance-suite.css', 'utf8').replace(/\.fs(?=[\s.:#>+~,[{]|$)/g, '.finance-suite'));
root.walkComments(node => node.remove());
const canonical = root.nodes.map(node => node.toString().replace(/\s+/g, ' ').trim()).join('\n');
assert.equal(crypto.createHash('sha256').update(canonical).digest('hex'), fixture.financeSignature,
  'Review the finance style equivalence fixture when intentionally changing finance styles.');
const component = fs.readFileSync('components/finance/suite/finance-suite-root.tsx', 'utf8');
assert.match(component, /cn\("finance-suite fs", className\)/);

// The existing workspace sheets stay in exactly the same cascade order.
const bundle = postcss.parse(fs.readFileSync('app/styles/workspace-bundle.css', 'utf8'));
assert.deepEqual(bundle.nodes.filter(node => node.type !== 'comment').map(node => [node.type, node.name, node.params]),
  fixture.workspaceOrder.map(file => ['atrule', 'import', `"./${file}"`]));
const files = execFileSync('git', ['ls-files', 'app', 'features', 'components'], { encoding: 'utf8' }).trim().split('\n');
const importers = files.filter(file => /\.[jt]sx?$/.test(file) && !file.includes('.test.') &&
  /import ["']@\/app\/styles\/workspace-(?:bundle|redesign|controls|bodies|details|reference-layout)\.css["']/.test(fs.readFileSync(file, 'utf8')));
assert.deepEqual(importers, ['components/workspace/workspace-redesign.tsx']);
assert.match(fs.readFileSync(importers[0], 'utf8'), /import "@\/app\/styles\/workspace-bundle\.css"/);
console.log('Verified finance declaration equivalence and workspace stylesheet scope/order.');
