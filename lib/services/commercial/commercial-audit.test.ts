import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { writeCommercialSyncAudit } from "./commercial-audit";
import type { CommercialAuditEntry } from "./types";

test("commercial events use a valid action for both documents and preserve audit detail", async () => {
  const events: CommercialAuditEntry["event"][] = [
    "commercial.master_synced", "commercial.sync_blocked_finance_lock",
    "commercial.sync_rejected", "commercial.sync_not_confirmed",
    "commercial.sync_rolled_back", "commercial.sync_conflict",
  ];
  for (const event of events) {
    const rows: Record<string, unknown>[] = [];
    const client = { from: (table: string) => {
      assert.equal(table, "audit_logs");
      return { insert: async (row: Record<string, unknown>) => { rows.push(row); return { error: null }; } };
    } } as unknown as SupabaseClient<Database>;
    const entry: CommercialAuditEntry = {
      event, actorId: "actor", commercialLineId: "line", quotationId: "quote",
      campaignHeaderId: "campaign", assignmentIds: ["assignment"],
      sourceSide: "quotation", occurredAt: "2026-11-30T12:00:00Z", result: "synced",
      oldData: { fee: 100 }, newData: { fee: 120 }, metadata: { reference: "retained" },
    };
    await writeCommercialSyncAudit(client, entry);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.map((row) => row.entity_id), ["quote", "campaign"]);
    for (const row of rows) {
      assert.equal(row.action, "update");
      assert.equal(row.actor_id, entry.actorId);
      assert.deepEqual(row.old_data, entry.oldData);
      assert.deepEqual(row.new_data, entry.newData);
      const metadata = row.metadata as Record<string, unknown>;
      assert.equal(metadata.event, event);
      assert.equal(metadata.reference, "retained");
      assert.deepEqual(metadata.assignment_ids, entry.assignmentIds);
    }
  }
});
