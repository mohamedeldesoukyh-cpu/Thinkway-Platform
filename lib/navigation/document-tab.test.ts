import assert from 'node:assert/strict';
import test from 'node:test';
import {documentTabDestination,preserveDocumentTab,closeDocumentTab} from './document-tab';

test('receipt and payment journal redirects retain new-tab context without marking direct opens',()=>{
  const destination='/accounting?company=c&journal=j#journals';
  for(const kind of ['mediaReceipt','creatorPayment']) {
    assert.equal(new URL(preserveDocumentTab(destination,`https://app.test/accounting?${kind}=id&documentTab=1`)).searchParams.get('documentTab'),'1');
    assert.equal(preserveDocumentTab(destination,`https://app.test/accounting?${kind}=id`),destination);
  }
});

test('marks all supported documents while preserving identity and source filters',()=>{
  for(const path of ['/billing/invoices/id/preview?layout=package&returnTo=%2Ffinance%3Fstatus%3Dposted','/accounting?journal=j#journals','/accounting?mediaReceipt=r#receipts','/accounting?creatorPayment=p#payments']) {
    const original=new URL(path,'https://app.test'), marked=new URL(documentTabDestination(path,original.origin));
    assert.equal(marked.searchParams.get('documentTab'),'1');
    marked.searchParams.delete('documentTab');
    assert.equal(marked.href,original.href);
  }
  for(const path of ['/campaigns','/api/invoices/id/document','https://elsewhere.test/accounting#payments']) assert.equal(documentTabDestination(path,'https://app.test'),path);
});

test('closes only marked document tabs, with a fallback if the browser refuses',()=>{
  const previous=globalThis.window;
  try {
    for(const marked of [true,false]) for(const allowed of [true,false]) {
      let closes=0, fallbacks=0;
      const browser={location:{href:'https://app.test/accounting'+(marked?'?documentTab=1':'')},closed:false,close(){closes++;this.closed=allowed;},setTimeout(fn:()=>void){fn();}};
      Object.assign(globalThis,{window:browser});
      closeDocumentTab(()=>fallbacks++);
      assert.equal(closes,marked?1:0);
      assert.equal(fallbacks,marked&&allowed?0:1);
    }
  } finally {Object.assign(globalThis,{window:previous});}
});
