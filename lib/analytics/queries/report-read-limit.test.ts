import assert from "node:assert/strict";
import test from "node:test";
import { createReadLimiter } from "./report-read-limit";

test("burst reporting reads stay bounded and preserve every result", async () => {
  const run = createReadLimiter(3, 64);
  let active = 0, peak = 0;
  const results = await Promise.all(Array.from({ length: 60 }, (_, i) => run(async () => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 2));
    active--;
    return i;
  })));
  assert.equal(peak, 3);
  assert.deepEqual(results, Array.from({ length: 60 }, (_, i) => i));
});

test("overload fails visibly and failed reads release their slots", async () => {
  const run = createReadLimiter(1, 1);
  let release!: () => void;
  const first = run(() => new Promise<void>(resolve => { release = resolve; }));
  const failed = run(async () => { throw new Error("database unavailable"); });
  await assert.rejects(run(async () => 3), /Reporting is busy/);
  release();
  await first;
  await assert.rejects(failed, /database unavailable/);
  assert.equal(await run(async () => 4), 4);
});
