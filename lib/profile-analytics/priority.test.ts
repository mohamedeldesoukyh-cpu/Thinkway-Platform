import assert from "node:assert/strict";
import test from "node:test";
import type { UnifiedCreatorResult } from "@/lib/creators/types";
import { resolveCreatorBrowsePlatformStats } from "@/lib/creators/resolve-browse-display-metrics";
import { buildDiscoveryCreatorViewModel } from "@/features/discovery/view-models/discovery-creator-view-model";
import { applySavedCreatorMetrics, type SavedCreatorMetrics, type StoredCreatorMetricAccount } from "./priority";
import { blendReportSnapshot, newerApifyRefresh, type ApifyRefresh } from "./apify-refresh";
import { normalizeAnalytics } from "./normalize";

const count = (value: number) => ({ value, confidence: "estimated" as const });

function fixture() {
  const creator = {
    unified_id: "inf:creator", influencer_id: "creator", display_name: "Test Creator", source_type: "internal", platforms: [
      { id: "instagram", platform: "instagram", handle: "@account", follower_count: 80, engagement_rate: 55,
        avg_likes: 40, avg_comments: 4, avg_views: 100, metadata: { avg_reels_plays: 130 },
        recent_publications: [{ views: 300, isVideo: true, likes: 40, comments: 4 }] },
      { id: "tiktok", platform: "tiktok", handle: "account", follower_count: 900, engagement_rate: 3 },
    ], default_metrics_platform_account_id: "instagram",
    metrics: { followers: count(80), engagement_rate: count(55), avg_likes: count(40), avg_comments: count(4),
      avg_views: count(100), posting_frequency_per_week: count(8) },
    rate_card: { agreedFee: 8000, currency: "EGP" }, suggested_currency: "EGP", notes: "Manual note",
    country_codes: [], categories: [], language_codes: [],
  } as unknown as UnifiedCreatorResult;
  const account: StoredCreatorMetricAccount = {
    id: "instagram", influencer_id: "creator", platform: "instagram", handle: "account", normalized_username: "account",
    metrics_is_manual_override: false, metrics_source: "synced", sync_source: "apify", field_sources: {},
    avg_reels_plays: 130, follower_count: 80, engagement_rate: 55, avg_likes: 40, avg_comments: 4, avg_views: 100,
  };
  const snapshot: SavedCreatorMetrics = {
    platform_account_id: "instagram", identity_key: "instagram:account", engagement_unit: "fraction", engagement_unit_fallback: null,
    performance: { follower_count: 120, engagement_rate: 1.7322, average_likes: 0, average_comments: null,
      average_views: 195, average_reels_views: 290 },
  };
  return { creator, account, snapshot };
}

function resolve({ creator, account, snapshot }: ReturnType<typeof fixture>) {
  return applySavedCreatorMetrics(creator, new Map([["instagram", account]]), new Map([["instagram", snapshot]]));
}

test("saved Phyllo metrics win in the shared Discovery and Shortlist view model, including zero and >100% ER", () => {
  const input = fixture();
  const untouched = structuredClone(input.creator);
  const result = resolve(input);
  const discovery = buildDiscoveryCreatorViewModel(result);
  const shortlist = buildDiscoveryCreatorViewModel(result, { platformFilter: ["instagram"] });
  for (const view of [discovery, shortlist]) {
    const stat = view.platformStats.find(row => row.key === "instagram");
    assert.equal(stat?.followers, 120);
    assert.equal(stat?.engagement, 173.22);
    assert.equal(stat?.avgViews, 290);
  }
  assert.equal(result.metrics.avg_likes.value, 0);
  assert.equal(result.metrics.avg_comments.value, 4);
  assert.equal(result.metrics.avg_views.value, 195);
  assert.equal(result.platforms[1], input.creator.platforms[1]);
  assert.equal(result.platforms[0].recent_publications, input.creator.platforms[0].recent_publications);
  assert.equal(result.rate_card, input.creator.rate_card);
  assert.equal(result.suggested_currency, "EGP");
  assert.equal(result.notes, "Manual note");
  assert.deepEqual(input.creator, untouched);
});

test("manual, imported, verified and legacy locked fields keep the exact stored value", () => {
  const input = fixture();
  input.account.field_sources = { follower_count: { source: "manual" }, engagement_rate: "oauth", avg_likes: "imported", avg_views: "verified" };
  input.account.follower_count = 0;
  input.account.engagement_rate = 7;
  const result = resolve(input);
  const [stat] = resolveCreatorBrowsePlatformStats(result);
  assert.equal(stat.followers, 0);
  assert.equal(stat.engagement, 7);
  assert.equal(stat.avgViews, 130);
  assert.equal(result.metrics.avg_likes.value, 40);
  assert.equal(result.metrics.avg_views.value, 100);

  input.account.metrics_is_manual_override = true;
  const locked = resolve(input);
  assert.equal(locked.platforms[0].engagement_rate, 7);
  assert.equal(locked.platforms[0].preferred_metrics?.avg_reels_plays, "protected");
  assert.equal(locked.platforms[0].metadata?.avg_reels_plays, 130);
});

test("account ownership, username and default platform isolation", () => {
  const input = fixture();
  assert.equal(applySavedCreatorMetrics(input.creator, new Map(), new Map()), input.creator);
  assert.equal(resolve({ ...input, snapshot: { ...input.snapshot, identity_key: "instagram:previous-owner" } }), input.creator);
  assert.equal(resolve({ ...input, account: { ...input.account, influencer_id: "different-creator" } }), input.creator);
  input.creator.default_metrics_platform_account_id = "tiktok";
  const result = resolve(input);
  assert.equal(result.platforms[0].follower_count, 120);
  assert.equal(result.metrics, input.creator.metrics);
});

test("without newer matching Apify evidence, the last saved Phyllo report keeps priority", () => {
  const input = fixture();
  input.creator.platforms[0] = { ...input.creator.platforms[0], follower_count: 110, avg_comments: 12, engagement_rate: 70 };
  input.account.follower_count = 110;
  const result = resolve(input);
  assert.equal(result.platforms[0].follower_count, 120);
  assert.equal(result.platforms[0].avg_comments, 12);
  assert.equal(result.platforms[0].engagement_rate, 173.22);
});

const apify: ApifyRefresh = {
  platform_account_id: "instagram", platform: "instagram", fetched_at: "2026-12-10T00:00:00Z", handle: "account", run_id: "run",
  followers: 110, following: null, postsCount: null, engagementRate: null, avgLikes: 30, avgComments: null,
  avgViews: null, avgReelsPlays: null, hashtags: ["newtag"], mentions: [],
  recentPublications: [{ url: "https://www.instagram.com/p/same/", caption: "New caption", likes: 12 }],
};

test("newer Apify metrics replace only fields it actually returned across Discovery, Shortlist and the report", () => {
  const { creator, account, snapshot } = fixture();
  Object.assign(account, { last_synced_at: apify.fetched_at, apify_run_id: "run", avatar_source: "apify",
    avatar_last_synced_at: apify.fetched_at, profile_picture_url: "https://cdn.example/new-avatar.png" });
  snapshot.saved_at = "2026-12-09T00:00:00Z";
  const maps = [new Map([["instagram", account]]), new Map([["instagram", snapshot]]), new Map([["instagram", apify]])] as const;
  const result = applySavedCreatorMetrics(creator, ...maps);
  const platform = result.platforms[0];
  for (const context of [undefined, { platformFilter: ["instagram"] }]) {
    const stat = buildDiscoveryCreatorViewModel(result, context).platformStats.find(row => row.key === "instagram");
    assert.equal(stat?.followers, 110);
    assert.equal(stat?.engagement, 173.22);
  }
  assert.equal(platform.avg_likes, 30);
  assert.equal(platform.avg_views, 195);
  assert.equal(result.rate_card, creator.rate_card);
  assert.equal(newerApifyRefresh(account, { ...apify, run_id: "other-run" }, snapshot.saved_at), undefined);

  const raw = { id: "saved", work_platform: { id: "ig" }, profile: {
    platform_username: "account", follower_count: 120, engagement_rate: 3, age_group: "25–34", image_url: "https://cdn.example/old.png",
    audience: { cities: [{ name: "Cairo", value: 0.61 }], gender_age_distribution: [{ name: "25–34", value: 0.5 }] },
    recent_contents: [{ url: "https://instagram.com/p/same", description: "Old caption", engagement: { likes: 9, comments: 5 } }],
  }};
  const paid = normalizeAnalytics(raw, { identifier: "account", work_platform_id: "ig" });
  const before = structuredClone(paid);
  const merged = blendReportSnapshot(paid, account, apify).document;
  assert.deepEqual(merged.fields.audiences, paid.fields.audiences);
  assert.deepEqual(merged.fields.classification, paid.fields.classification);
  assert.equal(merged.fields.identity.image_url, account.profile_picture_url);
  assert.deepEqual(merged.fields.topics.top_hashtags, ["newtag"]);
  assert.deepEqual(merged.fields.content.recent_contents, [
    { url: "https://www.instagram.com/p/same/", title: "New caption", description: "New caption", engagement: { likes: 12, comments: 5 } },
  ]);
  assert.equal(merged.fields.performance.follower_count, 110);
  assert.equal(merged.fields.performance.engagement_rate, 3);
  assert.deepEqual(paid, before);
});


test("saved creator facts override provider guesses while empty fields and protected categories keep their fallback", () => {
  const input = fixture();
  input.creator.categories = ["Apify category", "UGC"];
  input.creator.country_code = "US";
  input.creator.city = "Existing city";
  input.snapshot.classification = { category: { name: "Football" }, gender: "MALE", age_group: "25-34", language: "ar" };
  input.snapshot.location = { country: "Egypt" };
  input.snapshot.introduction = "Saved biography";
  input.snapshot.hashtags = [{ name: "matchday" }];
  const resolved = resolve(input);
  assert.equal(resolved.country_code, "EG");
  assert.equal(resolved.city, "Existing city");
  assert.equal(resolved.bio, "Saved biography");
  assert.deepEqual(resolved.categories, ["Football", "UGC"]);
  assert.deepEqual(resolved.platforms[0].hashtags, ["matchday"]);
  assert.equal(resolved.platforms[0].profile_analytics_facts?.gender, "MALE");
  assert.equal(resolved.platforms[0].profile_analytics_facts?.ageGroup, "25-34");
  assert.equal(resolved.platforms[1].profile_analytics_facts, undefined);
  input.creator.categories_manual = true;
  assert.deepEqual(resolve(input).categories, input.creator.categories);
});

test("a later sparse Apify result changes its returned facts while age, gender and creator country still come from the saved report", () => {
  const input = fixture();
  input.snapshot.saved_at = "2026-12-10T00:00:00Z";
  input.account.last_synced_at = "2026-12-12T01:00:00Z";
  input.snapshot.classification = { category: "Football", age_group: "25-34", gender: "FEMALE" };
  input.snapshot.location = { country_code: "EG", city: "Cairo" };
  input.snapshot.introduction = "Saved biography";
  input.snapshot.mentions = ["saved-account"];
  const original = structuredClone(input.snapshot);
  const refresh = {
    platform_account_id: "instagram", platform: "instagram", handle: "account", run_id: null,
    fetched_at: "2026-12-12T00:00:00Z", followers: 200, hashtags: ["nextmatch"], categories: ["Sports"],
  } as ApifyRefresh;
  const result = applySavedCreatorMetrics(input.creator, new Map([["instagram", input.account]]),
    new Map([["instagram", input.snapshot]]), new Map([["instagram", refresh]]));
  assert.equal(result.metrics.followers.value, 200);
  assert.deepEqual(result.categories, ["Sports"]);
  assert.equal(result.country_code, "EG");
  assert.equal(result.city, "Cairo");
  assert.equal(result.bio, "Saved biography");
  assert.equal(result.platforms[0].profile_analytics_facts?.ageGroup, "25-34");
  assert.equal(result.platforms[0].profile_analytics_facts?.gender, "FEMALE");
  assert.deepEqual(result.platforms[0].hashtags, ["nextmatch"]);
  assert.deepEqual(result.platforms[0].mentions, ["saved-account"]);
  assert.deepEqual(input.snapshot, original);
});
