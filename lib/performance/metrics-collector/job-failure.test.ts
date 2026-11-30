import assert from "node:assert/strict";
import { test } from "node:test";
import { EventEmitter } from "node:events";
import { setImmediate } from "node:timers/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import { invalidateCampaignPublicationsSchemaCache } from "@/lib/campaigns/campaign-publications-schema-runtime";
import { handlePublicationMetricsJobFailure, reportPublicationMetricsJobFailure } from "./job-failure";

const lockError = "This assignment or shared campaign setting is locked by a posted Accounting document.";
const input = {
  publicationId: "publication-1", campaignHeaderId: "campaign-1",
  triggeredBy: "scheduler", jobId: "job-1", attemptsMade: 3,
  maxAttempts: 3, error: "job stalled more than allowable limit",
};

function database(statusError: string | null, logThrows = false) {
  invalidateCampaignPublicationsSchemaCache();
  const updates: unknown[] = [];
  const logs: Record<string, unknown>[] = [];
  const client = {
    rpc: async () => ({ data: ["id", "campaign_header_id", "metrics_refresh_status", "metrics_refresh_attempted_at", "updated_at"], error: null }),
    from(table: string) {
      if (table === "campaign_publications") return {
        update(payload: unknown) {
          updates.push(payload);
          return { eq: () => ({ eq: async () => ({ error: statusError ? { message: statusError } : null }) }) };
        },
      };
      assert.equal(table, "publication_metric_sync_logs");
      return { insert: async (payload: Record<string, unknown>) => {
        if (logThrows) throw new Error("connection lost");
        logs.push(payload);
        return { error: null };
      } };
    },
  } as unknown as SupabaseClient;
  return { client, updates, logs };
}

test("posted assignment status rejection still records the original terminal failure", async () => {
  const db = database(lockError);
  assert.equal(await handlePublicationMetricsJobFailure(db.client, input), true);
  assert.equal(db.updates.length, 1);
  assert.equal(db.logs.length, 1);
  assert.equal(db.logs[0].error, input.error);
  assert.match((db.logs[0].response_summary as { statusUpdateError: string }).statusUpdateError, /locked by a posted Accounting document/);
});

test("successful terminal failure reporting updates status and writes an audit log", async () => {
  const db = database(null);
  assert.equal(await handlePublicationMetricsJobFailure(db.client, input), true);
  assert.equal((db.updates[0] as { metrics_refresh_status: string }).metrics_refresh_status, "failed");
  assert.equal((db.logs[0].response_summary as { statusUpdateError: unknown }).statusUpdateError, null);
});

test("retryable failures do not mark the publication terminal", async () => {
  const db = database(null);
  assert.equal(await handlePublicationMetricsJobFailure(db.client, { ...input, attemptsMade: 1, error: "timeout" }), false);
  assert.equal(db.updates.length, 0);
  assert.equal(db.logs.length, 0);
});

test("stalled jobs are terminal even before exhausting ordinary retries", async () => {
  const db = database(lockError);
  assert.equal(await handlePublicationMetricsJobFailure(db.client, { ...input, attemptsMade: 1 }), true);
  assert.equal(db.logs.length, 1);
});

test("sync log transport failures propagate to the worker rejection boundary", async () => {
  const db = database(lockError, true);
  await assert.rejects(handlePublicationMetricsJobFailure(db.client, input), /connection lost/);
});

test("failed event survives rejected status and audit writes and accepts the next job", async (t) => {
  const errors = t.mock.method(console, "error", () => {});
  const db = database(lockError, true);
  const worker = new EventEmitter();
  worker.on("failed", () => reportPublicationMetricsJobFailure(db.client, input));
  worker.emit("failed");
  await setImmediate();
  assert.ok(errors.mock.calls.some(({ arguments: args }) => args[0] === "[publication-metrics] failure reporting failed"));
  // node:test also fails this test if an unhandled rejection escapes.
  worker.emit("failed");
  await setImmediate();
  assert.equal(db.updates.length, 2);
});
