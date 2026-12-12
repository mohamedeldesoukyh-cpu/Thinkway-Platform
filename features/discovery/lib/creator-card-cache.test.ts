
import assert from "node:assert/strict";
import test from "node:test";
import { invalidateCreatorCard, loadCreatorCardPart } from "./creator-card-cache";

test("the same creator read shares in-flight and settled requests until invalidated", async () => {
  let reads = 0;
  const load = async () => ++reads;
  const first = loadCreatorCardPart("example", "history", load);
  assert.equal(first, loadCreatorCardPart("inf:example", "history", load));
  assert.equal(await first, 1);
  assert.equal(await loadCreatorCardPart("inf:example", "history", load), 1);
  invalidateCreatorCard("example");
  assert.equal(await loadCreatorCardPart("inf:example", "history", load), 2);
});

test("a missing or failed read can be retried", async () => {
  assert.equal(await loadCreatorCardPart("miss", "profile", async () => null), null);
  await assert.rejects(loadCreatorCardPart("miss", "profile", async () => { throw new Error("unavailable"); }), /unavailable/);
  assert.equal(await loadCreatorCardPart("miss", "profile", async () => "available"), "available");
});

test("invalidating while a read is in flight keeps its late result out of later opens", async () => {
  let resolve!: (value: string) => void;
  const original = loadCreatorCardPart("late", "profile", () => new Promise<string>(done => { resolve = done; }));
  await Promise.resolve();
  invalidateCreatorCard("late");
  const updated = loadCreatorCardPart("late", "profile", async () => "updated");
  resolve("old");
  assert.equal(await original, "old");
  assert.equal(await updated, "updated");
  assert.equal(await loadCreatorCardPart("late", "profile", async () => "unexpected"), "updated");
});
