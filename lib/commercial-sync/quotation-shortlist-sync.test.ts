import assert from "node:assert/strict";
import test from "node:test";
import { syncQuotationChangeToShortlist } from "./engine";

for (const scenario of ["existing", "new", "owned", "linked", "locked"] as const) {
  test(`quotation shortlist sync: ${scenario} creator preserves identity and ownership`, async () => {
    const writes: { table: string; operation: string; payload: Record<string, unknown> }[] = [];
    const filters: unknown[][] = [];
    const item = { id: "quote-item", influencer_id: "creator", profile_id: null,
      source_shortlist_item_id: scenario === "linked" ? "shortlist-item" : null,
      cost: 100, revenue: 150, sort_order: 5, deliverables: [{ type: "reel" }] };
    const supabase = { from(table: string) {
      let operation = "select";
      const query = {
        select() { return query; },
        eq(...args: unknown[]) { filters.push([table, ...args]); return query; },
        is(...args: unknown[]) { filters.push([table, ...args]); return query; },
        neq() { return query; }, limit() { return query; },
        update(payload: Record<string, unknown>) { operation = "update"; writes.push({ table, operation, payload }); return query; },
        insert(payload: Record<string, unknown>) { operation = "insert"; writes.push({ table, operation, payload }); return query; },
        maybeSingle() { return Promise.resolve(result()); },
        single() { return Promise.resolve(result()); },
        then(resolve: (value: unknown) => unknown) { return Promise.resolve(result()).then(resolve); },
      };
      function result() {
        if (operation === "update" || table === "audit_logs") return { data: null, error: null };
        if (table === "quotations") return { data: { id: "quote", shortlist_id: "list", status: scenario === "locked" ? "approved" : "draft" }, error: null };
        if (table === "quotation_items") {
          const isOwnerLookup = filters.some(f => f[0] === table && f[1] === "source_shortlist_item_id");
          return { data: isOwnerLookup ? (scenario === "owned" ? [{ id: "other-line" }] : []) : { ...item }, error: null };
        }
        if (table === "discovery_shortlist_items") return { data: operation === "insert" || scenario !== "new" ? { id: "shortlist-item" } : null, error: null };
        throw new Error(table);
      }
      return query;
    } };
    await syncQuotationChangeToShortlist(supabase as never, { quotationId: "quote", quotationItemId: item.id, actorId: "actor", event: "deliverables" });
    if (scenario === "locked" || scenario === "owned") {
      assert.equal(writes.length, 0);
      return;
    }
    const shortlistWrites = writes.filter(w => w.table === "discovery_shortlist_items");
    assert.equal(shortlistWrites.length, 1);
    assert.equal(shortlistWrites[0].operation, scenario === "new" ? "insert" : "update");
    assert.equal(shortlistWrites[0].payload.cost, 100);
    assert.equal(shortlistWrites[0].payload.revenue, 150);
    assert.deepEqual(shortlistWrites[0].payload.deliverables, item.deliverables);
    if (scenario !== "new") {
      assert.equal("sort_order" in shortlistWrites[0].payload, false);
      assert.equal("influencer_id" in shortlistWrites[0].payload, false);
    }
    if (scenario === "existing") {
      assert.ok(filters.some(f => f[1] === "merge_record_key" && f[2] === "00000000-0000-0000-0000-000000000000"));
      assert.ok(filters.some(f => f[1] === "collapse_group_id" && f[2] === null));
      assert.ok(writes.some(w => w.table === "quotation_items" && w.payload.source_shortlist_item_id === "shortlist-item"));
    }
  });
}
