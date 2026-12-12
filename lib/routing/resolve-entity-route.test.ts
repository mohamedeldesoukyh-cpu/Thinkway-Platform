import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { pickEntityIdBySlugMatch, resolveEntityIdByRouteKey } from "./resolve-entity-route";

it("compact campaign links resolve only a unique visible UUID prefix", async () => {
  const first = { id: "0fcc5e8d-1111-4111-8111-111111111111" };
  const second = { id: "0fcc5e8d-2222-4222-8222-222222222222" };
  for (const [visibleRows, expected] of [[[], null], [[first], first.id], [[first, second], null]] as const) {
    let reads = 0;
    const db = { from: () => {
      reads++;
      return { select: () => ({ gte: () => ({ lte: () => ({
        limit: async () => ({ data: visibleRows, error: null }),
      }) }) }) };
    } } as unknown as Parameters<typeof resolveEntityIdByRouteKey>[0];
    assert.equal(await resolveEntityIdByRouteKey(db, "campaign_headers", "wimpy-november-camp-0fcc5e8d"), expected);
    assert.equal(reads, 1);
  }
});

it("invalid route encoding stops before a database query", async () => {
  const db = { from: () => assert.fail("Unexpected lookup") } as unknown as Parameters<typeof resolveEntityIdByRouteKey>[0];
  assert.equal(await resolveEntityIdByRouteKey(db, "campaign_headers", "invalid-%"), null);
});

it("quotation and shortlist numbers resolve without querying nonexistent document_number", async () => {
  for (const [table, key] of [["quotations", "QT-26-62"], ["discovery_shortlists", "SL-26-54"]] as const) {
    for (const found of [true, false]) {
      const columns: string[] = [];
      const db = { from: () => ({ select: () => ({ eq: (column: string) => {
        columns.push(column);
        return { maybeSingle: async () => ({ data: found ? { id: "resolved" } : null, error: null }) };
      } }) }) } as unknown as Parameters<typeof resolveEntityIdByRouteKey>[0];
      assert.equal(await resolveEntityIdByRouteKey(db, table, key), found ? "resolved" : null);
      assert.ok(columns.length > 0);
      assert.ok(columns.every(column => column === "serial_number"));
    }
  }
});

describe("pickEntityIdBySlugMatch", () => {
  const shortlistId = "d5170908-e5f6-4789-a012-3456789abcde";
  const otherId = "aaaaaaaa-e5f6-4789-a012-3456789abcde";

  it("matches slug and short id", () => {
    assert.equal(
      pickEntityIdBySlugMatch(
        [
          {
            id: shortlistId,
            name: "Wavemaker x NBK Bank - Summer Influencers Campaign",
          },
          { id: otherId, name: "Other shortlist" },
        ],
        "wavemaker-x-nbk-bank-summer-influencers-campaign",
        "d5170908",
        "name"
      ),
      shortlistId
    );
  });

  it("falls back to unique id-prefix match when slug text differs", () => {
    assert.equal(
      pickEntityIdBySlugMatch(
        [
          { id: shortlistId, name: "Different shortlist" },
          { id: otherId, name: "Other shortlist" },
        ],
        "wavemaker-x-nbk-bank-summer-influencers-campaign",
        "d5170908",
        "name"
      ),
      shortlistId
    );
  });

  it("accepts a unique id-prefix match when slug differs slightly", () => {
    assert.equal(
      pickEntityIdBySlugMatch(
        [
          { id: shortlistId, slug: "stored-slug", name: "Stored name" },
          { id: otherId, name: "Other shortlist" },
        ],
        "different-slug",
        "d5170908",
        "name"
      ),
      shortlistId
    );
  });

  it("matches by short id when slug text is stale after rename", () => {
    const renamedId = "fdd5a739-e5f6-4789-a012-3456789abcde";
    assert.equal(
      pickEntityIdBySlugMatch(
        [
          {
            id: renamedId,
            slug: "new-shortlist-name",
            name: "New shortlist name",
          },
          { id: otherId, name: "Other shortlist" },
        ],
        "live-event-coverage-influencer-engagement-formula-1",
        "fdd5a739",
        "name"
      ),
      renamedId
    );
  });
});
