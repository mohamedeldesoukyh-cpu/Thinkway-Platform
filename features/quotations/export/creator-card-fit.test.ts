import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { CREATOR_CARD_FIT_SCRIPT } from './creator-card-fit';

test('overflow is rejected before a card reaches the footer, without clipping its text', () => {
  for (const bottom of [1000, 1060]) {
    const attributes = new Map<string,string>();
    const card = {getBoundingClientRect:()=>({bottom}), querySelector:()=>({textContent:'Creator <name>'})};
    const page = {style:{display:''}, querySelector:()=>({getBoundingClientRect:()=>({top:1040})}), querySelectorAll:()=>[card]};
    const notices: unknown[]=[];
    const document = {querySelectorAll:()=>[page], documentElement:{setAttribute:(key:string,value:string)=>attributes.set(key,value)},
      createElement:()=>({setAttribute:()=>{},style:{cssText:''},textContent:''}),
      body:{querySelectorAll:()=>[page],prepend:(notice:unknown)=>notices.push(notice)}};
    runInNewContext(CREATOR_CARD_FIT_SCRIPT,{document});
    assert.equal(attributes.has('data-report-layout-error'),bottom===1060);
    assert.equal(notices.length,bottom===1060 ? 1 : 0);
    assert.equal(page.style.display,bottom===1060 ? 'none' : '');
    if(bottom===1060) assert.match(attributes.get('data-report-layout-error')!,/Shorten|shorten/);
  }
});
