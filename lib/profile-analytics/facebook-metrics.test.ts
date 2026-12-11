import assert from "node:assert/strict";
import test from "node:test";
import { savedFacebookMetrics } from "./facebook-metrics";

const empty = {
  follower_count: 0,
  following_count: null,
  engagement_rate: null,
  avg_views: null,
  avg_likes: null,
  avg_comments: null,
  posts_count: 0,
  metrics_source: "unavailable",
  metrics_is_manual_override: false,
  metrics_last_synced_at: null,
};

test("unsynced placeholder zeros produce an empty Facebook report", () => {
  assert.equal(savedFacebookMetrics(empty), null);
});

test("saved Facebook metrics preserve trusted zeros and the stored engagement rate", () => {
  const savedAt = "2026-12-11T09:00:00Z";
  const report = savedFacebookMetrics({
    ...empty, metrics_source: "synced", metrics_last_synced_at: savedAt,
    follower_count: 1740, avg_likes: 28, engagement_rate: 3.2,
  });
  assert.deepEqual(report, { savedAt, values: { followers: 1740, posts: 0, average_likes: 28, engagement_rate: 3.2 } });
});
