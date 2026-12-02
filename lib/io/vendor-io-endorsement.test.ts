import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import assets from "./client-io-endorsement-assets.json";
import { fixtureData } from "./vendor-io-endorsement.fixture";
import { renderVendorIoHtml } from "./vendor-io-template-render";
import { generateVendorIoDocument } from "./vendor-io-document-service";
import { renderLiveVendorIoHtml } from "./render-live-vendor-io-html";
import { signedVendorIoHtml, typedSignatureSvg } from "./vendor-io-signature";

test("new and generated Vendor IOs embed the exact Client IO artwork on the Thinkway side", () => {
  for (const status of ["draft", "generated"]) {
    const html = renderVendorIoHtml({ ...fixtureData([]), status });
    assert.equal(html.split('data-vendor-io-endorsement="1"').length - 1, 1);
    assert.ok(html.includes(`src="${assets.signature}"`));
    assert.ok(html.includes(`src="${assets.stamp}"`));
    assert.ok(html.indexOf('data-vendor-io-endorsement') < html.indexOf('<div class="sig-box party">'));
    assert.match(html, /Influencer \/ Agency/);
    const signed = signedVendorIoHtml({ html, name: "Test Creator", signedAt: "2026-12-01T10:00:00Z",
      documentHash: "a".repeat(64), signatureDataUrl: `data:image/svg+xml;base64,${Buffer.from(typedSignatureSvg("Test Creator")).toString("base64")}` });
    assert.ok(signed.includes(`src="${assets.stamp}"`));
    assert.match(signed, /alt="Creator signature"/);
  }
});

function savedClient(io: Record<string, unknown>, signature: unknown = null) {
  return { from(table: string) {
    assert.ok(["vendor_ios", "vendor_io_signatures"].includes(table));
    const query = { select() { return query; }, eq() { return query; },
      async single() { return { data: io, error: null }; },
      async maybeSingle() { return { data: table === "vendor_io_signatures" ? signature : io, error: null }; } };
    return query;
  } } as unknown as SupabaseClient;
}

test("issued legacy IOs stay byte-identical in preview and regeneration without writes", async () => {
  for (const status of ["sent", "delivered", "approved"]) {
    const html = `<html><body>Original ${status} agreement</body></html>`;
    const db = savedClient({ status, terms_html: html, document_number: "VIO-OLD", generated_pdf_url: "original.pdf", created_at: "2026-11-01" });
    assert.equal(await renderLiveVendorIoHtml(db, "old"), html);
    const result = await generateVendorIoDocument(db, "old");
    assert.equal(result.html, html);
    assert.equal(result.pdfUrl, "original.pdf");
  }
});

test("signed agreements retain their original signature and PDF without restamping", async () => {
  const signed = { signed_html: "<body>Original signed document</body>", signed_pdf_path: "signed.pdf", signed_at: "2026-11-01" };
  const db = savedClient({ document_number: "VIO-OLD" }, signed);
  assert.equal((await generateVendorIoDocument(db, "old")).html, signed.signed_html);
  assert.equal(await renderLiveVendorIoHtml(db, "old"), signed.signed_html);
});

test("issued documents without their original snapshot fail closed", async () => {
  const db = savedClient({ status: "approved" });
  await assert.rejects(generateVendorIoDocument(db, "old"), /original issued IO is unavailable/);
  await assert.rejects(renderLiveVendorIoHtml(db, "old"), /original delivered IO is unavailable/);
});
