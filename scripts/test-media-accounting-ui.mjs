import fs from 'node:fs';import http from 'node:http';import assert from 'node:assert/strict';import{createRequire}from'node:module';import{build}from'esbuild';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH||'../services/discovery-worker/node_modules/playwright');
const root=process.cwd(),out=root+'/.tmp/media-accounting-ui';fs.mkdirSync(out,{recursive:true});
const company='11111111-1111-4111-8111-111111111111',party='22222222-2222-4222-8222-222222222222',doc='33333333-3333-4333-8333-333333333333',assignment='44444444-4444-4444-8444-444444444444';
const accounts=[['112001','Bank','Asset','Debit','Posting'],['121001','Clients','Asset','Debit','Control','Customer'],['211001','Vendors','Liability','Credit','Control','Supplier / creator'],['131001','Vendor advances','Asset','Debit','Control','Supplier / creator'],['221001','Client advances','Liability','Credit','Control','Customer'],['712001','FX gain','Revenue','Credit','Posting'],['722001','FX loss','Expense','Debit','Posting']].map(([code,name,type,normal,kind,subledger])=>({code,name,type,normal,kind,subledger,active:true}));
fs.writeFileSync(out+'/entry.tsx',`import React from 'react';import{createRoot}from'react-dom/client';import{SettlementDesk}from ${JSON.stringify(root+'/features/accounting/settlement-desk.tsx')};const kind=new URLSearchParams(location.search).get('prepare');createRoot(document.getElementById('root')).render(<main className="tw-accounting"><SettlementDesk setup={${JSON.stringify({company:{id:company,name:'QA',base_currency:'EGP',currencies:['EGP']},access:{manage:true},accounts,years:[],periods:[],mappings:[]})}} kind={kind} onBusyChange={()=>{}}/></main>);`);
await build({plugins:[{name:'server-actions',setup(b){b.onLoad({filter:/attachment-actions\.ts$/},()=>({contents:'export const listAccountingAttachments=async()=>({ok:true,proofs:[]}); export const prepareAccountingAttachment=async()=>({ok:false}); export const completeAccountingAttachment=async()=>({ok:false}); export const viewAccountingAttachment=async()=>({ok:false}); export const removeAccountingAttachment=async()=>({ok:false});',loader:'js'}));}}],entryPoints:[out+'/entry.tsx'],bundle:true,outfile:out+'/app.js',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','process.env':'{}'}});
let posts=[],failNext=true;
const server=http.createServer(async(req,res)=>{const url=new URL(req.url,'http://localhost');res.setHeader('Content-Type','application/json');
 if(url.pathname==='/api/accounting/media-source')return res.end(JSON.stringify({party,partyLabel:'QA creator/client',currency:'EGP',control:url.searchParams.get('kind')==='receipt'?'121001':'211001',documents:[doc],assignment:url.searchParams.get('kind')==='payment'?assignment:null,reference:'Campaign QA',sourceLabel:'QA linked source'}));
 if(url.pathname==='/api/accounting/allocations'){
  if(req.method==='POST'){let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);posts.push(body);if(body.operation==='post'&&failNext){failNext=false;res.statusCode=503;return res.end(JSON.stringify({error:'Temporary connection failure'}));}if(body.operation==='quote'){const v=body.value;return res.end(JSON.stringify({currency:'EGP',base:'EGP',rate:'1',date:v.date,amount:v.amount,cash:v.amount,allocated:v.amount,carrying:v.amount,advance:'0',advanceBase:'0',gain:'0',lines:v.lines.map(l=>({...l,number:'IC-26-1',base:l.amount}))}));}return res.end(JSON.stringify({ok:true}));}
  const mode=url.searchParams.get('mode');return res.end(JSON.stringify(mode==='vouchers'?{rows:[],count:0}:mode==='open'?[{id:doc,number:'IC-26-1',date:'2026-01-01',due:null,total:'100',settled:'0',outstanding:'100',currency:'EGP',account:'211001'}]:mode==='parties'?[{id:party,code:'1',name:'QA creator/client'}]:mode==='rates'?{EGP:'1'}:[]));
 }
 if(url.pathname==='/app.js'){res.setHeader('Content-Type','application/javascript');return res.end(fs.readFileSync(out+'/app.js'));}
 if(url.pathname==='/style.css'){res.setHeader('Content-Type','text/css');return res.end(fs.readFileSync('features/accounting/accounting.css'));}
 if(url.pathname==='/api/accounting/receipts')return res.end(JSON.stringify({rows:[],invoices:[],count:0}));
 if(url.pathname.startsWith('/api/'))return res.end('{}');
 res.setHeader('Content-Type','text/html');res.end('<html><head><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 for(const kind of ['payment','receipt']){
  posts=[];failNext=true;await page.goto('http://127.0.0.1:'+server.address().port+'/?prepare='+kind+'&'+(kind==='payment'?'assignment='+assignment:'invoice='+doc));
  await page.getByText('From Media:',{exact:false}).waitFor();await page.getByLabel('Allocate IC-26-1').waitFor();
  await page.getByLabel(kind==='payment'?'Debit amount paid':'Credit amount received',{exact:true}).fill('40');
  assert.equal(await page.getByLabel('Allocate IC-26-1').inputValue(),'40.00');
  await page.getByRole('button',{name:'Preview journal & allocations',exact:true}).click();
  await page.getByRole('checkbox').last().check();
  await page.getByRole('button',{name:'Save & post',exact:true}).click();await page.getByRole('alert').waitFor();
  assert.equal(await page.getByLabel(kind==='payment'?'Debit amount paid':'Credit amount received',{exact:true}).inputValue(),'40.00');
  await page.getByRole('button',{name:'Save & post',exact:true}).click();await page.getByRole('status').filter({hasText:'Voucher posted'}).waitFor();
  const writes=posts.filter(p=>p.operation==='post');assert.equal(writes.length,2);assert.equal(writes[0].id,writes[1].id);assert.deepEqual(writes[0].value.lines,[{id:doc,amount:'40.00'}]);assert.ok(await page.evaluate(()=>localStorage.getItem('thinkway-accounting-settlement')));assert.equal(new URL(page.url()).searchParams.has('prepare'),false);
  await page.screenshot({path:out+'/'+kind+'-posted.png'});
 }
 assert.deepEqual(errors,[]);console.log('PASS: payment and receipt handoff, source allocations, review/confirm, failed-save retention, stable retry ID and Media refresh signal');
}finally{if(errors.length)console.error(errors);await browser.close();await new Promise(r=>server.close(r));}
