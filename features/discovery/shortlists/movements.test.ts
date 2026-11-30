import assert from "node:assert/strict";
import { test } from "node:test";
import { logCreatorMovementsBatch, type LogMovementInput } from "./movements";

test("bulk removal records every creator in one audit insert", async () => {
  const inserts: unknown[][] = [];
  const db = { from(table: string) {
    assert.equal(table, "creator_movements");
    return { async insert(rows: unknown[]) { inserts.push(rows); return { error: null }; } };
  } } as unknown as Parameters<typeof logCreatorMovementsBatch>[0];
  const inputs: LogMovementInput[] = Array.from({ length: 30 }, (_, i) => ({
    action: "creator_removed", sourceType: "shortlist", sourceId: "shortlist-a",
    destinationType: "removed", destinationId: null, performedBy: "actor-a",
    influencerId: `creator-${i}`, unifiedId: `unified-${i}`, notes: "Bulk removed from shortlist.",
  }));
  await logCreatorMovementsBatch(db, inputs);
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].length, 30);
  assert.deepEqual(inserts[0].map(row => (row as { influencer_id: string }).influencer_id), inputs.map(row => row.influencerId));
  await logCreatorMovementsBatch(db, []);
  assert.equal(inserts.length, 1);
});
