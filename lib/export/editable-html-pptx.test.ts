import assert from "node:assert/strict";
import { writeFile, mkdir } from "node:fs/promises";
import JSZip from "jszip";
import { buildEditableHtmlPptx } from "./editable-html-pptx";

async function main() {
  const buffer = await buildEditableHtmlPptx(`<!doctype html><html><head><style>
    body{margin:0}.page{width:960px;height:540px;background:linear-gradient(120deg,#102050,#004fff);position:relative}
    .card{position:absolute;left:60px;top:70px;width:340px;height:300px;background:white;border-radius:18px;padding:20px;box-sizing:border-box}
    h1{font:700 28px Arial;color:#142030}p{font:16px Arial;color:#142030}a{color:#004fff}
    .photo{width:60px;height:60px} .hidden{display:none}
    table{position:absolute;left:450px;top:70px;border-collapse:collapse;color:white}
    td{padding:12px;border-bottom:2px solid #ff6600;border-right:1px solid #00ff00}
    </style></head><body><section class="page"><div class="card creator-card"><h1>Creator Alpha</h1>
    <p>One reel and two stories</p><p><b>EGP 12,500</b></p><a href="https://example.com/creator">Creator profile</a>
    <img class="photo" alt="Portrait" src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2MCIgaGVpZ2h0PSI2MCI+PGNpcmNsZSBjeD0iMzAiIGN5PSIzMCIgcj0iMzAiIGZpbGw9IiNmZjcwMDAiLz48L3N2Zz4="/>
    <span class="hidden">DO NOT EXPORT</span></div><table><tr><td>Client</td><td>Amount</td></tr><tr><td>Alpha</td><td>100</td></tr></table></section></body></html>`, "Editable preview", {
      printBackground:true, margin:{top:"0",left:"0",right:"0",bottom:"0"}, viewport:{width:960,height:540}, pageSelector:".page",
    });
  const zip = await JSZip.loadAsync(buffer);
  const slide = await zip.file("ppt/slides/slide1.xml")!.async("string");
  assert.match(slide, /Creator Alpha/);
  assert.match(slide, /One reel and two stories/);
  assert.match(slide, /EGP 12,500/);
  assert.doesNotMatch(slide, /DO NOT EXPORT/);
  assert.ok((slide.match(/<p:sp>/g) ?? []).length >= 5, "Native card and text objects");
  assert.equal((slide.match(/<p:pic>/g) ?? []).length, 1, "Only the portrait is selectable on the slide; the background cannot intercept dragging");
  const layouts = await Promise.all(Object.keys(zip.files).filter(p=>/^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(p)).map(p=>zip.file(p)!.async("string")));
  assert.ok(layouts.some(xml=>xml.includes("<p:pic>")), "Background remains separately editable in Slide Master");
  assert.match(slide, /txBox="1"/);
  assert.match(slide, /<p:grpSp>/, "Creator card moves as a group and can be ungrouped");
  assert.match(slide, /a:hlinkClick/);
  assert.equal((slide.match(/name="Border Bottom: td"/g) ?? []).length, 4, "Internal horizontal table dividers remain editable lines");
  assert.equal((slide.match(/name="Border Right: td"/g) ?? []).length, 4, "Internal vertical table dividers remain editable lines");
  const sharp = (await import("sharp")).default;
  const media = await Promise.all(Object.keys(zip.files).filter(p=>/^ppt\/media\/.*\.png$/.test(p)).map(p=>zip.file(p)!.async("nodebuffer")));
  for (const asset of media) {
    const {data,info} = await sharp(asset).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    if (info.width < 200) assert.equal(data[3], 0, "Portrait corners stay transparent, without the underlying page/card baked in");
    else {
      const at = (Math.round(info.height*.2)*info.width+Math.round(info.width*.1))*4;
      assert.ok(data[at] < 100, "Background contains only the gradient, not the white card or its text");
    }
  }
  await mkdir(".tmp/editable-pptx",{recursive:true});
  await writeFile(".tmp/editable-pptx/editable-fixture.pptx",buffer);
  console.log("Editable slide structure passed");
}
main().catch(e=>{console.error(e);process.exitCode=1});
