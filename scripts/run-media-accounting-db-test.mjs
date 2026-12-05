// Development only; combines the shared fixtures and bridge assertions in one rollback.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
const folder=resolve('.tmp/media-accounting-tests');mkdirSync(folder,{recursive:true});
const fixture=readFileSync('scripts/test-tw-accounting-allocations.sql','utf8').replace(/ROLLBACK;\s*$/,'');
const target=resolve(folder,'cycle.sql');
writeFileSync(target,fixture+'\n'+readFileSync('scripts/test-media-accounting-settlement.sql','utf8')+'\nROLLBACK;\n');
console.log('Run with the DEVELOPMENT database runner: '+target);
