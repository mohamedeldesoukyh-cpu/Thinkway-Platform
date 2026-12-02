import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadCreatorListClientIdentity} from './creator-list-client-logo';
function db(client:unknown,group:unknown,fail=false){return {from(table:string){return {select(){return this},eq(){return this},async maybeSingle(){return {data:table==='clients'?client:group,error:fail?new Error('Lookup failed'):null}}}}} as any;}
test('group name wins even without a logo, with no mismatched client artwork',async()=>{
 assert.deepEqual(await loadCreatorListClientIdentity(db({name:'Client',logo_url:'https://unused-client-logo',group_id:'g'},{name:'Group',logo_url:null}),'c'),{name:'Group',logo:null});
});
test('no group falls back to client name; missing client is safe',async()=>{
 assert.deepEqual(await loadCreatorListClientIdentity(db({name:'Client',logo_url:null,group_id:null},null),'c'),{name:'Client',logo:null});
 assert.equal(await loadCreatorListClientIdentity(db(null,null),'c'),null);
});
test('lookup failures never silently publish the wrong identity',async()=>{
 await assert.rejects(loadCreatorListClientIdentity(db(null,null,true),'c'),/Could not load/);
});

test('group artwork wins and clients without a group use their own artwork', async () => {
 const sharp = (await import('sharp')).default;
 const png = async (width: number) => `data:image/png;base64,${(await sharp({create:{width,height:8,channels:4,background:'#0044aa'}}).png().toBuffer()).toString('base64')}`;
 const clientLogo = await png(12), groupLogo = await png(24);
 for (const grouped of [true,false]) {
  const identity = await loadCreatorListClientIdentity(db({name:'Client',logo_url:clientLogo,group_id:grouped?'g':null},{name:'Group',logo_url:groupLogo}),'c',true);
  assert.equal(identity?.name,grouped?'Group':'Client');
  const buffer = Buffer.from(identity!.logo!.split(',')[1],'base64');
  assert.equal((await sharp(buffer).metadata()).width,grouped?24:12);
  const pixels = await sharp(buffer).ensureAlpha().raw().toBuffer();
  assert.deepEqual([...pixels.subarray(0,4)],[255,255,255,255]);
 }
});
