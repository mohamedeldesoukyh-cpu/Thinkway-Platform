import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import JSZip from "jszip";
import { mockDetail, mockItem } from "./quotation-pptx-fixture";
import { buildQuotationDocument } from "./quotation-document";
import { buildQuotationPptxBuffer } from "./quotation-pptx";
import { QUOTATION_TEMPLATE_OPTIONS } from "./quotation-template";

async function main() {
  await mkdir(".tmp/editable-pptx",{recursive:true});
  const requested = process.argv.slice(2);
  for (const {id} of QUOTATION_TEMPLATE_OPTIONS.filter(t=>!requested.length || requested.includes(t.id))) {
    const doc = buildQuotationDocument(mockDetail(), {template:id, audience: id === "creator-list-cost" ? "internal" : "client"});
    const buffer = await buildQuotationPptxBuffer(doc);
    const zip = await JSZip.loadAsync(buffer);
    const slides = await Promise.all(Object.keys(zip.files).filter(p=>/^ppt\/slides\/slide\d+\.xml$/.test(p)).map(p=>zip.file(p)!.async("string")));
    assert.ok(slides.length > 1, `${id}: preview pages exported`);
    for (const [i,slide] of slides.entries()) {
      assert.match(slide, /<a:t>/, `${id} page ${i+1}: native text, not a full-page screenshot`);
      assert.ok((slide.match(/<p:sp>/g)??[]).length > 1, `${id}: multiple movable objects`);
    }
    assert.match(slides.join(""), /Creator A/, `${id}: creator name editable`);
    assert.doesNotMatch(slides.join(""), /Promise\.all|document\.fonts/, "No scripts in exported text");
    await writeFile(`.tmp/editable-pptx/${id}.pptx`,buffer);
    console.log(`${id}: ${slides.length} editable slides passed`);
  }
  const selected = await buildQuotationPptxBuffer(buildQuotationDocument(mockDetail(),{template:"creator-list"}),{excludedPages:[1]});
  const selectedZip = await JSZip.loadAsync(selected);
  assert.equal(Object.keys(selectedZip.files).filter(p=>/^ppt\/slides\/slide\d+\.xml$/.test(p)).length,3,"PPTX respects excluded preview pages");
  console.log("Preview page selection passed");
  const multi = await buildQuotationPptxBuffer(buildQuotationDocument(mockDetail({items:Array.from({length:6},(_,i)=>mockItem({
    id:`item-${i}`,influencer_id:`creator-${i}`,creator_name:i===5?"سهر عاشور":"Creator "+(i+1),handle:`@creator${i}`,
    sort_order:i,service_description:"1× IG Reel + 2× Stories — full campaign scope",
  }))}),{template:"creator-list"}));
  const multiZip = await JSZip.loadAsync(multi);
  const cardSlide = await multiZip.file("ppt/slides/slide2.xml")!.async("string");
  assert.equal((cardSlide.match(/name="Creator card"/g)??[]).length,6,"Each creator has a separately movable native group");
  assert.match(cardSlide,/سهر عاشور/,"Arabic name remains editable");
  await writeFile(".tmp/editable-pptx/six-creators.pptx",multi);
  console.log("Six-card grouping and Arabic text passed");
}
main().catch(e=>{console.error(e);process.exitCode=1});
