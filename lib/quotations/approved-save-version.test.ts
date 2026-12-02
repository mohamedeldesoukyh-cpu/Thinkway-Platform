import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveApprovedSaveTarget, revisionItemId, type ApprovedSaveTarget } from "./approved-save-version";

test("cancel keeps edits on the approved page without creating a version", async () => {
  const target = { current: null };
  const result = await resolveApprovedSaveTarget(target, async () => false, async () => { throw new Error("must not create"); });
  assert.equal(result, null);
  assert.equal(target.current, null);
});

test("confirmation creates one draft and failed-save retries reuse its exact service mapping", async () => {
  const target: { current: ApprovedSaveTarget | null } = { current: null };
  let confirmations = 0, creations = 0;
  const confirm = async () => { confirmations++; return true; };
  const create = async () => { creations++; return { newQuotationId: "draft-v2", versionNumber: 2, itemIdMap: { old1: "new1", old2: "new2" } }; };
  const first = await resolveApprovedSaveTarget(target, confirm, create);
  const retry = await resolveApprovedSaveTarget(target, confirm, create);
  assert.equal(first, retry);
  assert.equal(confirmations, 1);
  assert.equal(creations, 1);
  assert.equal(revisionItemId(retry, "old2"), "new2");
  assert.throws(() => revisionItemId(retry, "missing"), /Could not match/);
  assert.equal(revisionItemId(null, "original-draft-item"), "original-draft-item");
});

test("failed creation can be retried without pretending a target was created", async () => {
  const target = { current: null };
  await assert.rejects(resolveApprovedSaveTarget(target, async () => true, async () => { throw new Error("unavailable"); }), /unavailable/);
  assert.equal(target.current, null);
});
