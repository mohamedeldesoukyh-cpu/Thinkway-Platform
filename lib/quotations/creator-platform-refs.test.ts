import assert from "node:assert/strict";
import { test } from "node:test";
import { creatorPlatformRefsSchema } from "./creator-platform-refs";

const id = "33cdad24-33ef-4d39-9958-f4d4ce2ce2cb";
test("accepts real unified browse references without altering lookup identities", () => {
  const refs = [{ unified_id: `inf:${id}` }, { unified_id: `dis:${id}` },
    { unified_id: id }, { influencer_id: id }, { profile_id: id }];
  assert.deepEqual(creatorPlatformRefsSchema.parse(refs), refs);
});
test("rejects malformed identifiers and oversized batches", () => {
  for (const value of ["inf:invalid", `other:${id}`, "", "dis:", `inf:dis:${id}`]) {
    assert.equal(creatorPlatformRefsSchema.safeParse([{ unified_id: value }]).success, false);
  }
  assert.equal(creatorPlatformRefsSchema.safeParse([{ influencer_id: `inf:${id}` }]).success, false);
  assert.equal(creatorPlatformRefsSchema.safeParse(Array(101).fill({ profile_id: id })).success, false);
});
