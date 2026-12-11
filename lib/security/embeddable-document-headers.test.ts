import assert from "node:assert/strict";
import test from "node:test";

import { EMBEDDABLE_DOCUMENT_FRAME_HEADERS, SAVED_DOCUMENT_FRAME_HEADERS } from "./embeddable-document-headers";
import { buildApiSecurityHeaders, buildDocumentSecurityHeaders } from "./security-headers";

test("platform defaults deny framing", () => {
  const docs = buildDocumentSecurityHeaders();
  const api = buildApiSecurityHeaders();
  assert.equal(docs["X-Frame-Options"], "DENY");
  assert.match(docs["Content-Security-Policy"] ?? "", /frame-ancestors 'none'/);
  assert.doesNotMatch(docs["Content-Security-Policy"] ?? "", /'unsafe-eval'/);
  assert.equal(api["X-Frame-Options"], "DENY");
});

test("saved IO snapshots allow only same-origin embedding without scripts or forms", () => {
  const headers = SAVED_DOCUMENT_FRAME_HEADERS;
  assert.equal(headers["X-Frame-Options"], "SAMEORIGIN");
  assert.match(headers["Content-Security-Policy"], /frame-ancestors 'self'/);
  assert.match(headers["Content-Security-Policy"], /sandbox allow-same-origin;/);
  assert.doesNotMatch(headers["Content-Security-Policy"], /allow-scripts|allow-forms/);
  assert.equal(headers["Cache-Control"], "private, no-store");
});

test("embeddable preview HTML allows same-origin framing only", () => {
  assert.equal(EMBEDDABLE_DOCUMENT_FRAME_HEADERS["X-Frame-Options"], "SAMEORIGIN");
  assert.match(
    EMBEDDABLE_DOCUMENT_FRAME_HEADERS["Content-Security-Policy"],
    /frame-ancestors 'self'/
  );
  assert.doesNotMatch(
    EMBEDDABLE_DOCUMENT_FRAME_HEADERS["Content-Security-Policy"],
    /frame-ancestors 'none'/
  );
});
