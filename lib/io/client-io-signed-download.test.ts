import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import Module from "node:module";
import path from "node:path";

test("signed CIO HTML and PDF use immutable evidence even without saved=1", async () => {
  const pdf = Buffer.from("%PDF-exact-signed-evidence");
  const html = '<html><body data-io-signature="signed">Client signature</body></html>';
  let missingPdf = false;
  const db = { from(table: string) {
    const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: table === "client_ios"
      ? { document_number: "CIO-26-1", terms_html: "Unsigned source" }
      : { signed_pdf_path: "io/signed/original.pdf" }, error: null }) }; return q;
  } };
  const fixture = {
    createSupabaseServerClient: async () => db,
    requireApiPermission: async () => ({ userId: "reviewer" }),
    loadApprovedClientIoHtml: async () => html,
    downloadIoDocumentBuffer: async (_db: unknown, _bucket: string, storedPath: string) => {
      assert.equal(storedPath, "io/signed/original.pdf"); return missingPdf ? null : pdf;
    },
    renderLiveClientIoHtml: async () => { throw new Error("Must not regenerate signed terms"); },
    renderHtmlToPdf: async () => { throw new Error("Must not regenerate signed PDF"); },
    CLIENT_IO_DOCUMENTS_BUCKET: "client-io-documents",
  };
  const { outputFiles } = await build({ entryPoints: ["app/api/client-ios/[id]/document/route.ts"], bundle: true,
    write: false, platform: "node", format: "cjs", packages: "external", plugins: [{ name: "isolated-signature-services", setup(b) {
      b.onResolve({ filter: /supabase\/server$|auth\/api-auth$|load-saved-client-io-html$|io-document-storage$|render-live-client-io-html$|vendor-io-pdf$|client-io-document-service$/ }, a => ({ path: a.path, namespace: "fixture" }));
      b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: "module.exports = globalThis.__signedDownloadFixture;", loader: "js" }));
    } }] });
  const globals = globalThis as typeof globalThis & { __signedDownloadFixture?: typeof fixture };
  globals.__signedDownloadFixture = fixture;
  const filename = path.resolve("signed-download-fixture.cjs");
  const runtime = new Module(filename);
  runtime.paths = (Module as any)._nodeModulePaths(process.cwd());
  try { (runtime as any)._compile(outputFiles[0].text, filename); } finally { delete globals.__signedDownloadFixture; }
  for (const suffix of ["", "&saved=1", "&layout=summary", "&download=1"]) {
    const result = await runtime.exports.GET(new Request(`https://fixture.test/api/client-ios/io/document?format=pdf${suffix}`), { params: Promise.resolve({ id: "io" }) });
    assert.equal(result.status, 200);
    assert.deepEqual(Buffer.from(await result.arrayBuffer()), pdf);
  }
  const preview = await runtime.exports.GET(new Request("https://fixture.test/api/client-ios/io/document?format=html"), { params: Promise.resolve({ id: "io" }) });
  assert.equal(await preview.text(), html);
  missingPdf = true;
  const unavailable = await runtime.exports.GET(new Request("https://fixture.test/api/client-ios/io/document?format=pdf"), { params: Promise.resolve({ id: "io" }) });
  assert.notEqual(unavailable.status, 200);
});
