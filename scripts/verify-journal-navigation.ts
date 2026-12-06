/** Read-only PostgREST integration check. Never creates journals or consumes numbers. */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {parse} from 'dotenv';
import {createClient} from '@supabase/supabase-js';
import {journalPrecedingFilter} from '../features/accounting/journal-register-position';

async function main(){
 const [envFile,expectedProject,company,email]=process.argv.slice(2);
 if(!envFile||!expectedProject||!company||!email)throw Error('Provide env file, expected project, company, and existing test user');
 const env=parse(fs.readFileSync(envFile));
 const url=env.NEXT_PUBLIC_SUPABASE_URL?.trim();
 if(!url||new URL(url).hostname!==expectedProject+'.supabase.co')throw Error('Database target mismatch');
 const admin=createClient(url,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
 // Accounting tables intentionally reject service_role access. Exercise the
 // existing user's real read policy; generateLink does not send an email.
 const link=await admin.auth.admin.generateLink({type:'magiclink',email});if(link.error)throw link.error;
 const db=createClient(url,env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
 const login=await db.auth.verifyOtp({token_hash:link.data.properties.hashed_token,type:'email'});if(login.error)throw login.error;
 try {
 const header='id,created_at,voucher_number,status,workflow,entry_kind';
 const scopes=[{},...['draft','posted','pending','cancelled'].map(status=>({status})),...['transfer','opening','closing'].map(workflow=>({workflow})),{entry_kind:'expense'}];
 let checked=0;
 for(const scope of scopes){
  const query=(head=false)=>{let q=db.from('tw_accounting_journals').select(header,{count:'exact',head}).eq('company_id',company).gte('entry_date','2026-01-01').lte('entry_date','2026-12-31');for(const [key,value] of Object.entries(scope))q=q.eq(key,value);return q;};
  const ordered=()=>query().order('created_at',{ascending:false}).order('voucher_number',{ascending:false,nullsFirst:false}).order('id');
  const rows: {id:string;created_at:string;voucher_number:string|null}[]=[];
  for(let page=0;;page++){
   const result=await ordered().range(page*50,page*50+49);if(result.error)throw Error(result.error.message);
   rows.push(...(result.data??[]));if(rows.length===(result.count??0))break;
   assert.ok(result.data?.length,'Register page unexpectedly empty');
  }
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length,'Duplicate journal across pages');
  // Exercise the same server filter against every anchor, including tied
  // timestamps, nullable vouchers, filters, and all 50-row page boundaries.
  for(let start=0;start<rows.length;start+=6){
   await Promise.all(rows.slice(start,start+6).map(async(row,offset)=>{
    const result=await query(true).or(journalPrecedingFilter(row));if(result.error)throw Error(result.error.message);
    const expected=start+offset;assert.equal(result.count,expected,'Anchor position mismatch');
    assert.equal(rows[Math.floor(expected/50)*50+expected%50].id,row.id);
   }));
  }
  checked+=rows.length;
  console.log(JSON.stringify({scope:Object.keys(scope).length?scope:'all JVs',journals:rows.length,pages:Math.ceil(rows.length/50),result:'PASS'}));
 }
 console.log(`PASS ${checked} journal-position checks across complete and filtered registers; read-only.`);
 } finally {await db.auth.signOut({scope:'local'});}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
