import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { searchRecords } from "./records";

const actor = { media: true, accounting: false, manage: false, admin: false };
const creatorId = "12345678-1234-1234-1234-123456789abc";
const hiddenId = "bad00000-1234-1234-1234-123456789abc";
const invoiceId = "98765432-1234-1234-1234-123456789abc";

function scopedDb() {
  const tables: string[] = [];
  const limits: number[] = [];
  const filters: string[] = [];
  const db = {
    from(table: string) {
      tables.push(table);
      let visibleCreator = false;
      const response = () => ({
        error: null,
        data: table === "invoices" ? [{ id: invoiceId, document_number: "INV-2026-0001" }] :
          visibleCreator ? [{ id: creatorId, display_name: "Visible Creator" }] : [],
      });
      const chain = {
        select: () => chain, not: () => chain, order: () => chain, eq: () => chain,
        or(value: string) { filters.push(value); return chain; },
        limit(value: number) { limits.push(value); return chain; },
        in(_field: string, ids: string[]) { visibleCreator = table === "influencers" && ids.includes(creatorId); return chain; },
        abortSignal: async () => response(),
      };
      return chain;
    },
    rpc: async () => ({ data: [
      { source_type: "influencer", creator_id: hiddenId, rank: 10 },
      { source_type: "influencer", creator_id: creatorId, rank: 9 },
    ], error: null }),
  };
  return { db: db as unknown as SupabaseClient, tables, limits, filters };
}

test("skips disallowed record providers before issuing any reads", async () => {
  const { db, tables, limits } = scopedDb();
  const { items } = await searchRecords(db, new Set(), actor, "mara", new AbortController().signal);
  assert.deepEqual(tables.sort(), ["brands", "campaign_headers", "clients", "influencers"].sort());
  assert.equal(items.length, 0);
  assert.ok(limits.every(limit => limit <= 4));
});

test("RLS-visible rows are required even when privileged creator ranking returns more IDs", async () => {
  const { db } = scopedDb();
  const { items } = await searchRecords(db, new Set(["discovery.read"]), actor, "@mara", new AbortController().signal);
  assert.deepEqual(items.map(item => item.href), ["/discovery/search?creator=inf%3A" + creatorId]);
  assert.equal(JSON.stringify(items).includes(hiddenId), false);
});

test("authorized invoice search expands displayed references and links to the document", async () => {
  const { db, filters } = scopedDb();
  const { items, partial } = await searchRecords(db, new Set(["finance.read"]), actor, "INV-26-1", new AbortController().signal);
  assert.equal(partial, false);
  assert.ok(filters.some(value => value.includes('document_number.ilike."INV-2026-0001"')));
  assert.equal(items[0]?.href, "/billing/invoices/" + invoiceId);
  assert.equal(items[0]?.label, "INV-26-1");
});
