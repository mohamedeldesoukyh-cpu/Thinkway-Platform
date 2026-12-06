import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {DocumentWindowLink} from './document-window-link';

test('invoice layouts keep native new-tab navigation and preserve the source filters', () => {
  const previousWindow=globalThis.window;
  Object.assign(globalThis,{React,window:{location:{origin:'https://app.example.test',pathname:'/finance/invoices',search:'?status=posted',hash:'#results'},dispatchEvent(){throw Error('Invoice must not navigate the source tab');}}});
  try {
    for(const layout of ['detailed','by_creator','package']) {
      const link=DocumentWindowLink({href:`/billing/invoices/invoice-id/preview?layout=${layout}`,children:'View invoice'});
      assert.equal(link.props.target,'_blank');
      assert.equal(link.props.rel,'noopener noreferrer');
      let prevented=false;
      const event={currentTarget:{href:link.props.href},button:0,defaultPrevented:false,preventDefault(){prevented=true;}};
      link.props.onClick(event);
      assert.equal(prevented,false);
      const destination=new URL(event.currentTarget.href);
      assert.equal(destination.searchParams.get('returnTo'),'/finance/invoices?status=posted#results');
      assert.equal(destination.searchParams.get('layout'),layout);
    }
  } finally {Object.assign(globalThis,{window:previousWindow});}
});
