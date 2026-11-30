import assert from "node:assert/strict";
import { test } from "node:test";
import { isTransientAuthError } from "./transient-auth-error";
test("outages are distinguished from invalid credentials and absent sessions", () => {
  for (const status of [500, 502, 503, 504, 520, 522, 524]) assert.equal(isTransientAuthError({ status }), true);
  assert.equal(isTransientAuthError({ name: "AuthRetryableFetchError" }), true);
  assert.equal(isTransientAuthError({ message: "fetch failed" }), true);
  for (const error of [null, { status: 401 }, { status: 400, code: "refresh_token_not_found" }, { name: "AuthSessionMissingError" }]) assert.equal(isTransientAuthError(error), false);
});
