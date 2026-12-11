export function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export const username = (value: string) => value.trim().replace(/^@/, "").toLowerCase();

const PROFILE_GROUPS = {
  identity: ["external_id", "platform_username", "url", "image_url", "full_name", "biography", "introduction", "is_verified", "is_private", "is_protected", "location"],
  classification: ["platform_account_type", "gender", "age_group", "language", "is_official_artist", "category"],
  performance: ["follower_count", "following_count", "subscriber_count", "video_count", "total_like_count", "friends_count", "total_views", "play_count", "content_count", "average_likes", "average_comments", "average_views", "average_reels_views", "average_dislikes", "average_shares", "average_saves", "engagement_rate", "sponsored_posts_performance", "posts_hidden_likes_percentage_value", "engagement_rate_histogram", "recent_posts_stat", "is_median", "views"],
  content: ["top_contents", "recent_contents", "sponsored_contents"],
  growth: ["reputation_history"],
  topics: ["top_hashtags", "top_mentions", "top_interests", "brand_affinity", "profile_relevant_tags"],
  audiences: ["audience", "audience_likers", "audience_likes", "audience_commenters", "significant_followers", "significant_followers_percentage", "significant_likers_percentage", "significant_commenters", "significant_commenters_percentage", "credibility_score", "credibility_score_band", "gender_distribution", "follower_reachability", "likers_not_followers_percentage", "audience_location"],
  relatedProfiles: ["lookalikes"],
  contacts: ["contact_details"],
  livestream: ["livestream_metrics"],
  estimates: ["creator_gmv", "shop_metrics", "pricing", "pricing_explanations", "base_rate", "base_cpm", "views_multiplier", "category_multiplier", "audience_location_multiplier", "content_type"],
} as const;

const ROOT_GROUPS = {
  audiences: ["audience"],
  contacts: ["contact_details"],
  estimates: ["pricing", "pricing_explanations", "creator_gmv"],
} as const;

const audienceDimensions = ["countries", "cities", "languages", "gender_age_distribution", "ethnicities", "brand_affinity", "interests", "follower_types"] as const;

function audienceDistributions(fields: Record<string, unknown>) {
  const populations = {
    followers: object(fields.audience ?? fields.root_audience),
    likers: object(fields.audience_likers),
  };
  return Object.entries(populations).flatMap(([population, audience]) => audienceDimensions.flatMap(dimension => {
    const rows = audience[dimension];
    if (!Array.isArray(rows)) return [];
    return rows.flatMap(value => {
      const row = object(value);
      const label = row.code ?? row.name ?? row.gender;
      if (typeof label !== "string" || typeof row.value !== "number" || !Number.isFinite(row.value) || row.value < 0) return [];
      return [{ population, dimension, label, value: row.value, ageRange: typeof row.age_range === "string" ? row.age_range : null, unit: "provider_value" as const }];
    });
  }));
}

const canonicalFields = {
  displayName: ["full_name", "text"],
  bio: ["introduction", "text"],
  avatarUrl: ["image_url", "url"],
  verified: ["is_verified", "boolean"],
  followers: ["follower_count", "count"],
  following: ["following_count", "count"],
  subscribers: ["subscriber_count", "count"],
  postsCount: ["content_count", "count"],
} as const;

export type AnalysisIdentity = { identifier: string; work_platform_id: string };
type Evidence = { value: unknown; source: "phyllo"; path: string; observedAt: string | null };
export type AnalyticsDocument = ReturnType<typeof normalizeAnalytics>;

export function normalizeAnalytics(raw: unknown, expected: AnalysisIdentity) {
  const root = object(raw);
  const profile = object(root.profile);
  const platform = object(root.work_platform);
  const reportId = root.id;
  if (typeof reportId !== "string" || !reportId.trim()
    || platform.id !== expected.work_platform_id
    || typeof profile.platform_username !== "string"
    || username(profile.platform_username) !== username(expected.identifier)) {
    throw new Error("invalid_report_identity");
  }
  if (!Object.values(PROFILE_GROUPS).flat().some(key => !["platform_username", "external_id", "url"].includes(key) && profile[key] != null)) {
    throw new Error("incomplete_report");
  }
  const timestamp = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
  const generatedAt = timestamp(profile.report_generated_at ?? root.report_generated_at);
  const updatedAt = timestamp(profile.updated_at ?? root.updated_at);
  const fields: Record<string, Record<string, unknown>> = {};
  const assigned = new Set(["id", "work_platform", "profile", "status", "updated_at", "report_generated_at", "is_part_of_creator_list"]);
  const assignedProfile = new Set(["updated_at", "report_generated_at"]);
  for (const [group, keys] of Object.entries(PROFILE_GROUPS)) {
    fields[group] = {};
    for (const key of keys) {
      assignedProfile.add(key);
      if (Object.hasOwn(profile, key)) fields[group][key] = profile[key];
    }
  }
  for (const [group, keys] of Object.entries(ROOT_GROUPS)) {
    for (const key of keys) {
      assigned.add(key);
      const target = key === "audience" || key === "contact_details" ? "root_" + key : key;
      if (root[key] != null || (Object.hasOwn(root, key) && !Object.hasOwn(fields[group], target))) fields[group][target] = root[key];
    }
  }
  const canonical: Record<string, Evidence> = {};
  for (const [field, [key, kind]] of Object.entries(canonicalFields)) {
    const actualKey = key === "introduction" && !profile[key] ? "biography" : key;
    const value = profile[actualKey];
    const valid = kind === "count" ? typeof value === "number" && Number.isSafeInteger(value) && value >= 0
      : kind === "boolean" ? typeof value === "boolean"
      : typeof value === "string" && value.trim().length > 0 && (kind !== "url" || /^https:\/\//i.test(value));
    if (valid) canonical[field] = { value, source: "phyllo", path: "profile." + actualKey, observedAt: updatedAt ?? generatedAt };
  }
  const providerProfile = Object.fromEntries(Object.entries(profile).filter(([key]) => !assignedProfile.has(key)));
  const metricUnits = object(providerProfile.metric_units);
  if (typeof profile.engagement_rate === "number" && metricUnits.engagement_rate == null && providerProfile.engagement_rate_unit == null) {
    // The Profile Analytics API returns a ratio, while Thinkway displays percentage points.
    providerProfile.metric_units = { ...metricUnits, engagement_rate: "fraction" };
  }
  return {
    schemaVersion: 1,
    metadata: { reportId, platform, generatedAt, updatedAt, method: "provider_default", isPartOfCreatorList: root.is_part_of_creator_list, status: root.status },
    canonical,
    audienceDistributions: audienceDistributions(fields.audiences),
    fields,
    extensions: {
      root: Object.fromEntries(Object.entries(root).filter(([key]) => !assigned.has(key))),
      profile: providerProfile,
    },
  };
}
