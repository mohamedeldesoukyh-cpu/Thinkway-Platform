import test from 'node:test';
import assert from 'node:assert/strict';
import {statementDescription} from './statement-description';
import {statementDocument,statementType} from './statement-document';
import {fixture} from './statement-document.test';
const base=fixture.rows[0];
const options={title:'Statement',company:'Thinkway',from:'2026-01-01',to:'2026-12-04',dateBasis:'Journal date',party:'',kind:'all',consolidate:false,details:true};

test('statement previews omit social title noise while preserving the resolved agency name',()=>{
 const row={...base,entered_description:'Creator cost',creator:'Coach Example (@coach_example) • Instagram photos and videos'};
 assert.equal(statementDescription(row,{showCreator:true}),'Creator cost / Coach Example');
 const agency={...row,creator:'Agency Legal Name'};
 assert.equal(statementDocument({...fixture,rows:[agency]}, {...options,showCreator:true}).sections[0].rows[0][3],'Creator cost / Agency Legal Name');
});
test('manual JV narration is preserved including bank and payment words written by the user',()=>{
 const description='Payment for bank photography / client approved\nSecond instalment';
 assert.equal(statementDescription({...base,transaction_type:'journal',description}),description);
});
test('payment uses entered narration, with creator and campaign independently optional',()=>{
 const r={...base,transaction_type:'payment',description:'Bank / generated text',entered_description:'Second instalment',creator:'Rana',campaign:'Delta'};
 assert.equal(statementDescription(r),'Second instalment');
 assert.equal(statementDescription(r,{showCreator:true}),'Second instalment / Rana');
 assert.equal(statementDescription(r,{showCampaign:true}),'Second instalment / Delta');
 assert.equal(statementDescription(r,{showCreator:true,showCampaign:true}),'Second instalment / Rana / Delta');
 const report=statementDocument({...fixture,rows:[r]}, {...options,showCreator:true,showCampaign:true});
 assert.equal(report.sections[0].rows[0][3],'Second instalment / Rana / Delta');
 assert.equal(report.sections[0].rows[0][2],'PY');
 assert.equal(statementType({...r,transaction_type:'receipt'}),'Rev');
});
test('legacy Media envelope hides generated fields without inventing narration',()=>{
 const id='0d83bd8d-b2bb-2280-0234-f9590529e84b';
 const r={...base,transaction_type:'payment',reference:'payment/'+id,description:'Bank / generated',entered_description:'Payment / Rana khalil | Food blogger / DELTA CAMPAIGN / TW-2026-0004-B / Media '+id,creator:'Rana khalil | Food blogger',campaign:null};
 assert.equal(statementDescription(r),'');
 assert.equal(statementDescription(r,{showCreator:true}),'Rana khalil | Food blogger');
 assert.equal(statementDescription(r,{showCampaign:true}),'DELTA CAMPAIGN / Camp#26-4-B');
 assert.doesNotMatch(statementDescription(r,{showCampaign:true,showCreator:true}),/Media|Payment|Bank/);
 assert.equal(statementDescription({...r,reference:'different'}),r.entered_description.replace('TW-2026-0004-B','Camp#26-4-B'));
});

test('embedded bank labels are hidden while JV narration and reference remain unchanged',()=>{
 const description='AAIB Savings ending 030201 / Transfer to Basma on behalf of Moustafa / FT26327M1R16';
 const r={...base,transaction_type:'journal',description,entered_description:description,auxiliary:'5 · Arab African International Bank - Savings / EGP'};
 assert.equal(statementDescription(r),'Transfer to Basma on behalf of Moustafa / FT26327M1R16');
 assert.equal(r.entered_description,description);
 assert.equal(statementDescription({...r,entered_description:'Arab African International Bank / USD / Personal funds cash deposit / Mohamed El Desouky'}),'Personal funds cash deposit / Mohamed El Desouky');
 assert.equal(statementDescription({...r,entered_description:'Transfer from AAIB Savings to cover expenses'}),'Transfer from AAIB Savings to cover expenses');
 const report=statementDocument({...fixture,rows:[r]},options);
 assert.equal(report.sections[0].rows[0][3],'Transfer to Basma on behalf of Moustafa / FT26327M1R16');
});

test('receipt narration includes settled invoice references in screen and preview',()=>{
 const r={...base,transaction_type:'receipt',entered_description:'Bank ref ABC',settled_invoice_numbers:'INV-2026-00003, INV-2026-00004, INV-2026-00006'};
 assert.equal(statementDescription(r),'Bank ref ABC / Settles INV-26-3, INV-26-4, INV-26-6');
 assert.match(String(statementDocument({...fixture,rows:[r]},options).sections[0].rows[0][3]),/Settles INV-26-3, INV-26-4, INV-26-6/);
});
