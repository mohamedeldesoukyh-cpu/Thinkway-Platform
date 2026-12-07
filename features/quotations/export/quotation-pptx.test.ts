import assert from "node:assert/strict";

import { buildQuotationDocument } from "@/features/quotations/export/quotation-document";
import { buildQuotationPptxBuffer } from "@/features/quotations/export/quotation-pptx";
import { QUOTATION_A4_LANDSCAPE } from "@/features/quotations/export/quotation-pptx-from-html";
import { buildQuotationTemplatePayload } from "@/features/quotations/templates/quotation-template-payload";
import { mockDetail, mockItem } from "./quotation-pptx-fixture";

async function assertWidescreenLayout(buffer: Buffer): Promise<void> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(buffer);
  const presentation = await zip.file("ppt/presentation.xml")?.async("string");
  assert.ok(presentation, "PPTX should include presentation.xml");
  // Reference deck: 13.333" × 7.5" (EMU cx≈12191695, cy=6858000). pptxgenjs uses 12192000×6858000.
  assert.match(presentation, /sldSz[^>]*cy="6858000"/);
  assert.match(presentation, /sldSz[^>]*cx="1219\d+"/);
}

async function assertA4LandscapeHtmlParityLayout(buffer: Buffer): Promise<void> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(buffer);
  const presentation = await zip.file("ppt/presentation.xml")?.async("string");
  assert.ok(presentation, "PPTX should include presentation.xml");
  // 297mm × 210mm → inches × 914400 EMU
  const cx = Math.round(QUOTATION_A4_LANDSCAPE.widthIn * 914400);
  const cy = Math.round(QUOTATION_A4_LANDSCAPE.heightIn * 914400);
  const actual = presentation.match(/sldSz[^>]*cx="(\d+)"[^>]*cy="(\d+)"/)!;
  assert.ok(Math.abs(Number(actual[1])-cx) < 1000, "Measured preview width matches A4 within a CSS pixel");
  assert.ok(Math.abs(Number(actual[2])-cy) < 1000, "Measured preview height matches A4 within a CSS pixel");
  const media = Object.keys(zip.files).filter((path) => path.startsWith("ppt/media/"));
  assert.ok(media.length >= 1, "Editable Showcase PPTX embeds separate visual assets");
  assert.ok(
    !media.some((path) => path.toLowerCase().endsWith(".svg")),
    "PPTX must not embed SVG media"
  );
  const slideXml = await Promise.all(
    Object.keys(zip.files)
      .filter((path) => /ppt\/slides\/slide\d+\.xml$/.test(path))
      .map(async (path) => zip.file(path)?.async("string") ?? "")
  );
  const joined = slideXml.join("\n");
  assert.match(joined, /<a:t>Creator A<\/a:t>/, "Creator name must remain editable text");
  // Native text and images retain their preview hyperlinks.
  assert.match(
    joined,
    /a:hlinkClick|hyperlink/,
    "Editable Showcase PPTX should preserve hyperlinks"
  );
}

async function main() {
  {
    const doc = buildQuotationDocument(mockDetail(), { template: "detailed" });
    const buffer = await buildQuotationPptxBuffer(doc);
    assert.ok(buffer.length > 5_000, "Detailed PPTX buffer should be non-trivial");
    assert.equal(buffer.subarray(0, 2).toString("ascii"), "PK", "PPTX should be a ZIP archive");
    await assertWidescreenLayout(buffer);
  }

  {
    const doc = buildQuotationDocument(mockDetail(), { template: "showcase" });
    const buffer = await buildQuotationPptxBuffer(doc);
    assert.ok(buffer.length > 5_000, "Showcase PPTX buffer should be non-trivial");
    assert.equal(buffer.subarray(0, 2).toString("ascii"), "PK");
    await assertA4LandscapeHtmlParityLayout(buffer);
  }

  {
    const doc = buildQuotationDocument(mockDetail(), { template: "showcase-lump-sum" });
    const buffer = await buildQuotationPptxBuffer(doc);
    assert.ok(buffer.length > 5_000, "Showcase Lump Sum PPTX buffer should be non-trivial");
    await assertA4LandscapeHtmlParityLayout(buffer);
  }

  {
    const doc = buildQuotationDocument(
      mockDetail({
        items: [
          mockItem({
            id: "collapse-leader",
            collapse_group_id: "cg-1",
            collapse_label: "Collap",
            creator_name: "Creator A",
            handle: "@creator_a",
            sort_order: 1,
            revenue: 250000,
            revenue_egp: 250000,
            deliverables: [{ platform: "instagram", type: "instagram_reel", quantity: 1 }],
          }),
          mockItem({
            id: "collapse-follower",
            influencer_id: "inf-2",
            collapse_group_id: "cg-1",
            collapse_label: "Collap",
            creator_name: "Creator B",
            handle: "@creator_b",
            sort_order: 2,
            revenue: 0,
            revenue_egp: 0,
            deliverables: [],
          }),
        ],
      }),
      { template: "detailed" }
    );
    assert.ok(doc.collapseContentGroups.length === 1);
    assert.match(doc.collapseContentGroups[0]?.packages[0]?.clientCost ?? "", /250,000 EGP/);
    const payload = buildQuotationTemplatePayload(doc);
    const collapFee = payload.feeLines.find((line) => line.deliverable.includes("Collap package"));
    assert.equal(collapFee?.grossFee, "250,000");
    const buffer = await buildQuotationPptxBuffer(doc);
    assert.ok(buffer.length > 5_000);
    await assertWidescreenLayout(buffer);

    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(buffer);
    const slideXml = await Promise.all(
      Object.keys(zip.files)
        .filter((path) => /ppt\/slides\/slide\d+\.xml/.test(path))
        .map(async (path) => zip.file(path)?.async("string") ?? "")
    );
    const joined = slideXml.join("\n");
    assert.match(joined, /SECTION 01 · COLLAB PACKAGES/);
    assert.match(joined, /CLIENT COST/);
    assert.match(joined, /· Packages/);
    assert.match(joined, /Collab ·/);
    assert.match(joined, /worth watching/);
    assert.match(joined, /SECTION 03 · TERMS/);
    const mediaFiles = Object.keys(zip.files).filter((path) =>
      path.startsWith("ppt/media/")
    );
    assert.ok(
      mediaFiles.length >= 3,
      `expected cover/content/closing background images, got ${mediaFiles.length}`
    );
  }

  {
    const doc = buildQuotationDocument(
      mockDetail({
        items: [
          mockItem({
            id: "collapse-leader",
            collapse_group_id: "cg-1",
            collapse_label: "Collap",
            creator_name: "Creator A",
            handle: "@creator_a",
            sort_order: 1,
            revenue: 250000,
            revenue_egp: 250000,
            deliverables: [{ platform: "instagram", type: "instagram_reel", quantity: 1 }],
          }),
          mockItem({
            id: "collapse-follower",
            influencer_id: "inf-2",
            collapse_group_id: "cg-1",
            collapse_label: "Collap",
            creator_name: "Creator B",
            handle: "@creator_b",
            sort_order: 2,
            revenue: 0,
            revenue_egp: 0,
            deliverables: [],
          }),
        ],
      }),
      { template: "showcase" }
    );
    const payload = buildQuotationTemplatePayload(doc);
    const followerGroup = doc.creatorGroups.find((group) => group.creator === "Creator B");
    assert.ok(followerGroup, "follower creator group exists");
    const followerPayload = payload.showcaseCreators.find(
      (creator) => creator.name === "Creator B"
    );
    assert.equal(
      followerPayload?.deliverables.length,
      0,
      "Collapse followers omit empty-priced rows"
    );
    const leaderPayload = payload.showcaseCreators.find((creator) => creator.name === "Creator A");
    assert.match(leaderPayload?.deliverables[0]?.service ?? "", /Collap package/);
    // Showcase creator pricing is client cost + agency fee.
    assert.equal(leaderPayload?.deliverables[0]?.grossFee, "250,133.33");
    const buffer = await buildQuotationPptxBuffer(doc);
    assert.ok(buffer.length > 5_000);
    await assertA4LandscapeHtmlParityLayout(buffer);
  }

  {
    const { readFileSync } = await import("node:fs");
    const { dirname, join } = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "quotation-pptx.ts"), "utf8");
    assert.match(source, /imageDataForPptxOriginal/, "Showcase PPTX embeds original publication bytes");
    assert.doesNotMatch(
      source,
      /cropExportImageBufferCover/,
      "Showcase PPTX must not Sharp-crop publication images"
    );
    assert.doesNotMatch(
      source,
      /1,\s*1,\s*640/,
      "Showcase PPTX must not downscale publications to 640px"
    );
  }

  {
    const { readFileSync } = await import("node:fs");
    const { dirname, join } = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const shared = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "../../../lib/export/thinkway-deck-pptx.ts"),
      "utf8"
    );
    assert.match(shared, /thinkwayImageDataForPptxOriginal/);
    assert.doesNotMatch(
      shared,
      /thinkwayImageDataForPptxCoverCrop|cropExportImageBufferCover/,
      "shared PPTX must not Sharp-crop avatars or publications"
    );
    assert.doesNotMatch(
      shared,
      /addThinkwayPublicationThumbs[\s\S]*1,\s*1,\s*640/,
      "shared PPTX publication thumbs must not Sharp-crop to 640px"
    );
    assert.match(
      shared,
      /addThinkwayCreatorAvatar[\s\S]*thinkwayImageDataForPptxOriginal/,
      "shared PPTX avatars embed original bytes"
    );
  }

  console.log("quotation-pptx.test.ts passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
