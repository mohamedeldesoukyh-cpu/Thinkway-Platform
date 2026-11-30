import assert from "node:assert/strict";
import test from "node:test";
import { createEciFactsCache } from "./facts-cache";

test("concurrent consumers share one read, scoped by creator and platform", async () => {
  const cache = createEciFactsCache();
  let calls = 0;
  const factory = async () => { calls++; await new Promise(r => setTimeout(r, 2)); return 42; };
  assert.deepEqual(await Promise.all(Array.from({ length: 20 }, () => cache.getOrCompute("audience_facts", "a", "instagram", factory))), Array(20).fill(42));
  assert.equal(calls, 1);
  await cache.getOrCompute("audience_facts", "b", "instagram", factory);
  await cache.getOrCompute("audience_facts", "a", "tiktok", factory);
  assert.equal(calls, 3);
});

test("failures can retry and clear prevents stale in-flight writes", async () => {
  const cache = createEciFactsCache();
  await assert.rejects(cache.getOrCompute("audience_facts", "a", null, () => { throw new Error("offline"); }), /offline/);
  let release!: (value: number) => void;
  const old = cache.getOrCompute("audience_facts", "a", null, () => new Promise<number>(r => { release = r; }));
  await Promise.resolve();
  cache.clear();
  assert.equal(await cache.getOrCompute("audience_facts", "a", null, () => 2), 2);
  release(1);
  await old;
  assert.equal(cache.peek("audience_facts", "a", null), 2);
});
