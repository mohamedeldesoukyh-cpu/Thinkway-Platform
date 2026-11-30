import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeEnrichmentRun, type EnrichmentRunInput } from "./audit";

const input: EnrichmentRunInput = {
  influencerId: "creator-a", trigger: "manual", priority: 1,
  status: "queued", jobId: "accepted-job", requestedBy: "authorized-user",
};

function recorder(error: { message: string } | null = null) {
  const rows: Record<string, unknown>[] = [];
  const db = { from(table: string) {
    assert.equal(table, "creator_enrichment_runs");
    return { insert: async (row: Record<string, unknown>) => {
      rows.push(row);
      return { error };
    } };
  } } as unknown as SupabaseClient;
  return { db, rows };
}

test("queued audit resolves the server client and preserves actor and job attribution", async () => {
  const { db, rows } = recorder();
  let resolutions = 0;
  await writeEnrichmentRun(async () => { resolutions++; return db; }, input);
  assert.equal(resolutions, 1);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].requested_by, "authorized-user");
  assert.equal(rows[0].job_id, "accepted-job");
  assert.equal(rows[0].influencer_id, "creator-a");
  assert.equal(rows[0].status, "queued");
});

test("existing worker clients and completion fields remain supported", async () => {
  const { db, rows } = recorder();
  await writeEnrichmentRun(db, { ...input, status: "completed", fieldsUpdated: ["followers"],
    completedAt: "2026-11-30T12:00:00Z", executionTrace: { finalStatus: "completed" } });
  assert.deepEqual(rows[0].fields_updated, ["followers"]);
  assert.equal(rows[0].completed_at, "2026-11-30T12:00:00Z");
  assert.deepEqual(rows[0].execution_trace, { finalStatus: "completed" });
});

test("client setup and database failures cannot fail an already accepted refresh", async (t) => {
  const messages: unknown[][] = [];
  t.mock.method(console, "error", (...args: unknown[]) => { messages.push(args); });
  await assert.doesNotReject(writeEnrichmentRun(() => { throw new Error("Missing server configuration"); }, input));
  await assert.doesNotReject(writeEnrichmentRun(recorder({ message: "Database unavailable" }).db, input));
  assert.equal(messages.length, 2);
});
