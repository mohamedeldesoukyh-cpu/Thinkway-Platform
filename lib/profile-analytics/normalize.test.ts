import assert from "node:assert/strict";
import test from "node:test";
import { normalizeAnalytics, object } from "./normalize";
import { signConfirmation, verifyConfirmation } from "./confirmation";

const identity = { identifier: "sample", work_platform_id: "9bb8913b-ddd9-430b-a66a-d74d846e6c66" };
const payload = {
  id: "report-1",
  work_platform: { id: identity.work_platform_id, name: "Instagram" },
  report_generated_at: "2026-12-07T12:00:00Z",
  profile: {
    platform_username: "@Sample", follower_count: 0, following_count: null, is_verified: false, full_name: "Sample Creator",
    average_likes: 42, engagement_rate: 150, location: { country: "EG" },
    audience: { gender_age_distribution: [{ gender: "OTHERS", age_range: "45-64", value: .15 }] },
    audience_likers: { countries: [{ code: "US", value: .2 }] },
    sponsored_contents: [{ type: "REELS", engagement: { view_count: 14, new_metric: 3 } }],
    livestream_metrics: { subscribers: { income: { min: 0, max: 34 } } },
    contact_details: [{ type: "email", " value": "fixture@example.test" }],
    new_family: { metric: 7 },
  },
  pricing: { currency: "USD", post_type: { reels: { min: 100, max: 300 } } },
  unexpected_root: ["retained"],
};

test("maps account identity and protected metric semantics while preserving all provider groups", () => {
  const report = normalizeAnalytics(payload, identity);
  assert.equal(report.canonical.followers.value, 0);
  assert.equal(report.canonical.verified.value, false);
  assert.equal(report.canonical.following, undefined);
  assert.equal(report.canonical.engagementRate, undefined);
  assert.equal(report.fields.performance.engagement_rate, 150);
  assert.deepEqual(report.fields.estimates.pricing, payload.pricing);
  assert.deepEqual(report.fields.audiences.audience, payload.profile.audience);
  assert.deepEqual(report.fields.audiences.audience_likers, payload.profile.audience_likers);
  assert.deepEqual(report.fields.content.sponsored_contents, payload.profile.sponsored_contents);
  assert.deepEqual(report.fields.livestream.livestream_metrics, payload.profile.livestream_metrics);
  assert.deepEqual(report.fields.contacts.contact_details, payload.profile.contact_details);
  assert.deepEqual(report.extensions.profile.new_family, payload.profile.new_family);
  assert.deepEqual(report.extensions.root.unexpected_root, payload.unexpected_root);
});

test("rejects another account, another platform and an identity-only result", () => {
  assert.throws(() => normalizeAnalytics(payload, { ...identity, identifier: "incorrect" }), /invalid_report_identity/);
  assert.throws(() => normalizeAnalytics(payload, { ...identity, work_platform_id: "incorrect" }), /invalid_report_identity/);
  assert.throws(() => normalizeAnalytics({ ...payload, profile: { platform_username: "sample" } }, identity), /incomplete_report/);
});

test("binds a confirmation to actor, account, provider and billing period", () => {
  const before = process.env.PHYLLO_CONFIRMATION_SECRET;
  process.env.PHYLLO_CONFIRMATION_SECRET = "local-fixture-signing-secret-32-characters";
  try {
    const binding = { actor: "person", account: "account", identifier: "sample", platformId: identity.work_platform_id, environment: "staging" };
    const signed = signConfirmation(binding, "sample-period", "latest-snapshot", 0);
    assert.equal(verifyConfirmation(signed, binding)?.maxUnits, 0);
    assert.ok(signed);
    const verified = verifyConfirmation(signed, binding);
    assert.equal(verified?.period, "sample-period");
    assert.equal(verified?.baseSnapshot, "latest-snapshot");
    assert.equal(verifyConfirmation(signed, {...binding, actor: "other"}), null);
    assert.equal(verifyConfirmation(signed, {...binding, environment: "production"}), null);
    assert.equal(verifyConfirmation(signed.slice(1), binding), null);
  } finally {
    if (before === undefined) delete process.env.PHYLLO_CONFIRMATION_SECRET;
    else process.env.PHYLLO_CONFIRMATION_SECRET = before;
  }
});

test("keeps distinct documented analytics across Instagram, TikTok, YouTube and Snapchat", () => {
  const fixtures = [
    { platform: "Instagram", profile: { average_reels_views: 2834 }, root: { pricing: { currency: "USD" } } },
    { platform: "TikTok", profile: { total_like_count: 12034, creator_gmv: { currency: "USD", price_range: { min: 700, max: 1200 } } }, root: { creator_gmv: null } },
    { platform: "YouTube", profile: { subscriber_count: 1398, video_count: 24 }, root: {} },
    { platform: "Snapchat", profile: { subscriber_count: 0, content_count: 17, average_views: 248 }, root: {} },
  ];
  for (const { platform, profile, root } of fixtures) {
    const document = normalizeAnalytics({
      ...root, id: platform, work_platform: { id: identity.work_platform_id, name: platform },
      profile: { platform_username: identity.identifier, ...profile },
    }, identity);
    assert.equal(document.metadata.platform.name, platform);
    for (const [key, value] of Object.entries(profile)) {
      assert.deepEqual(key === "creator_gmv" ? document.fields.estimates[key] : document.fields.performance[key], value);
    }
  }
});
test("retains the live Profile Analytics engagement fraction and maps sharing, saves and shop data", () => {
  const expected = { identifier: "sample", work_platform_id: "instagram-id" };
  const report = {
    id: "provider-report", work_platform: { id: expected.work_platform_id },
    profile: { platform_username: "sample", engagement_rate: 0.018543, average_shares: 69, average_saves: 0,
      shop_metrics: { products_sold: 0 }, report_generated_at: "2026-12-11T17:30:47.604Z", updated_at: "2026-12-03T12:49:04.578Z" },
  };
  const normalized = normalizeAnalytics(report, expected);
  assert.equal(normalized.fields.performance.engagement_rate, 0.018543);
  assert.equal(object(normalized.extensions.profile.metric_units).engagement_rate, "fraction");
  assert.equal(normalized.fields.performance.average_shares, 69);
  assert.equal(normalized.fields.performance.average_saves, 0);
  assert.deepEqual(normalized.fields.estimates.shop_metrics, { products_sold: 0 });
  assert.equal(normalized.metadata.generatedAt, report.profile.report_generated_at);
  assert.equal(normalized.metadata.updatedAt, report.profile.updated_at);
  const explicit = normalizeAnalytics({ ...report, profile: { ...report.profile, engagement_rate_unit: "percentage_points" } }, expected);
  assert.equal(explicit.extensions.profile.engagement_rate_unit, "percentage_points");
  assert.equal(explicit.extensions.profile.metric_units, undefined);
});
