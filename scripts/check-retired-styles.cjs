/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS interop for the PostCSS worker and its verification helpers. */
const assert=require('node:assert/strict');const fs=require('node:fs');const {uiSources}=require('./lib/ui-source-graph.cjs');
// Binary data URIs contain arbitrary letter sequences, not rendered class names.
const sources=uiSources(process.cwd());const text=sources.map(f=>fs.readFileSync(f,'utf8').replace(/data:[\w/+.-]+;base64,[A-Za-z0-9+/=]+/g, '')).join('\n');const tokens=new Set(text.match(/[a-zA-Z_][\w-]*/g));
// "platform-${displayPlatform}" is a publication React key, not a CSS class.
const prefixes=[...text.matchAll(/([a-zA-Z_][\w-]*-)\$\{/g)].map(m=>m[1]).filter(p=>p!=='platform-');
let count=0;for(const {file,absentClasses}of JSON.parse(fs.readFileSync('scripts/tests/retired-style-classes.json'))){for(const name of absentClasses){assert.ok(!tokens.has(name)&&!prefixes.some(p=>name.startsWith(p)),`Restore ${name} in ${file}: a live source now needs the retired style.`);count++;}}
console.log(`Verified ${count} retired style classes remain absent from ${sources.length} rendering sources.`);

