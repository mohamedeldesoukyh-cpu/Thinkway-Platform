import type { CreatorRecentPublication } from "@/lib/creators/types";
import { object, username, type AnalyticsDocument } from "./normalize";

export type ApifyRefreshAccount = {
  id: string;
  platform?: string | null;
  handle?: string | null;
  normalized_username?: string | null;
  sync_source?: string | null;
  last_synced_at?: string | null;
  apify_run_id?: string | null;
  metrics_is_manual_override?: boolean | null;
  metrics_source?: string | null;
  field_sources?: unknown;
  avatar_source?: string | null;
  avatar_last_synced_at?: string | null;
  profile_picture_url?: string | null;
};

export type ApifyRefresh = {
  platform_account_id: string;
  platform: string;
  fetched_at: string;
  handle: string | null;
  run_id: string | null;
  followers: unknown;
  following: unknown;
  postsCount: unknown;
  engagementRate: unknown;
  avgLikes: unknown;
  avgComments: unknown;
  avgViews: unknown;
  avgReelsPlays: unknown;
  hashtags: unknown;
  mentions: unknown;
  recentPublications: unknown;
  categories?: unknown;
  bio?: unknown;
  verified?: unknown;
};

export const apifyRefreshProjection = "platform_account_id,platform,fetched_at,handle:normalized_snapshot->>username,run_id:normalized_snapshot->>apifyRunId,followers:normalized_snapshot->followers,following:normalized_snapshot->following,postsCount:normalized_snapshot->postsCount,engagementRate:normalized_snapshot->engagementRate,avgLikes:normalized_snapshot->avgLikes,avgComments:normalized_snapshot->avgComments,avgViews:normalized_snapshot->avgViews,avgReelsPlays:normalized_snapshot->avgReelsPlays,hashtags:normalized_snapshot->hashtags,mentions:normalized_snapshot->mentions,recentPublications:normalized_snapshot->recentPublications,categories:normalized_snapshot->categories,bio:normalized_snapshot->bio,verified:normalized_snapshot->isVerified";

const metricFields = [
  ["follower_count", "follower_count", "followers"],
  ["following_count", "following_count", "following"],
  ["posts_count", "content_count", "postsCount"],
  ["engagement_rate", "engagement_rate", "engagementRate"],
  ["avg_likes", "average_likes", "avgLikes"],
  ["avg_comments", "average_comments", "avgComments"],
  ["avg_views", "average_views", "avgViews"],
  ["avg_reels_plays", "average_reels_views", "avgReelsPlays"],
] as const;

export const numberFromProvider = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

export function isProtectedAnalyticsField(account: ApifyRefreshAccount, field: string, metric = true) {
  const entry = object(account.field_sources)[field];
  const source = typeof entry === "string" ? entry : object(entry).source;
  return (metric && (account.metrics_is_manual_override === true || account.metrics_source === "manual"))
    || (typeof source === "string" && !["apify", "phyllo"].includes(source.toLowerCase()))
    || ["oauth", "oauth_verified"].includes(account.sync_source ?? "");
}

export function newerApifyRefresh(account: ApifyRefreshAccount, recent: ApifyRefresh | undefined, paidAt: string | null | undefined) {
  const handle = username(account.normalized_username || account.handle || "");
  if (!recent || !paidAt || !handle || account.sync_source !== "apify" || recent.platform_account_id !== account.id
    || account.platform !== recent.platform || !recent.handle || username(recent.handle) !== handle
    || (account.apify_run_id && recent.run_id && account.apify_run_id !== recent.run_id)) return undefined;
  const fetched = Date.parse(recent.fetched_at);
  return fetched > Date.parse(paidAt) && fetched <= Date.parse(account.last_synced_at ?? "") ? recent : undefined;
}

function postKeys(id: unknown, url: unknown) {
  const keys: string[] = [];
  if (typeof id === "number" || (typeof id === "string" && id.trim())) keys.push("id:" + id);
  if (typeof url === "string") {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "https:") keys.push(parsed.hostname.replace(/^www\./, "") + parsed.pathname.replace(/\/$/, ""));
    } catch { /* Ignore invalid provider URLs. */ }
  }
  return keys;
}

function mergePost(original: Record<string, unknown>, post: CreatorRecentPublication) {
  const engagement = { ...object(original.engagement) };
  for (const key of ["likes", "comments", "views"] as const) {
    if (numberFromProvider(post[key])) engagement[key] = post[key];
  }
  return {
    ...original, engagement,
    ...(post.caption?.trim() && { title: post.caption, description: post.caption }),
    ...(post.url && { url: post.url }),
    ...(post.thumbnail && { thumbnail_url: post.thumbnail }),
    ...(post.posted_at && { published_at: post.posted_at }),
    ...(post.contentType && { content_type: post.contentType }),
  };
}

export function blendReportSnapshot(document: AnalyticsDocument, account: ApifyRefreshAccount, refresh: ApifyRefresh) {
  const fields = {
    ...document.fields,
    identity: { ...document.fields.identity },
    performance: { ...document.fields.performance },
    topics: { ...document.fields.topics },
    content: { ...document.fields.content },
  };
  let changed = false;
  let engagementRefreshed = false;
  for (const [column, key, apifyKey] of metricFields) {
    const value = refresh[apifyKey];
    if (!numberFromProvider(value) || isProtectedAnalyticsField(account, column)) continue;
    const field = column === "follower_count" && account.platform === "youtube" ? "subscriber_count" : key;
    fields.performance[field] = value;
    changed = true;
    if (column === "engagement_rate") engagementRefreshed = true;
  }
  if (account.avatar_source === "apify" && account.profile_picture_url?.startsWith("https://")
    && Date.parse(account.avatar_last_synced_at ?? "") >= Date.parse(refresh.fetched_at)
    && !isProtectedAnalyticsField(account, "profile_picture_url", false)) {
    fields.identity.image_url = account.profile_picture_url;
    changed = true;
  }
  for (const [field, target] of [["hashtags","top_hashtags"], ["mentions","top_mentions"]] as const) {
    const values = refresh[field];
    if (Array.isArray(values) && values.some(value => typeof value === "string" && value.trim())
      && !isProtectedAnalyticsField(account, field, false)) {
      fields.topics[target] = values.filter(value => typeof value === "string" && value.trim());
      changed = true;
    }
  }

  if (Array.isArray(refresh.recentPublications) && refresh.recentPublications.length
    && !isProtectedAnalyticsField(account, "recent_publications", false)) {
    const posts = (refresh.recentPublications as CreatorRecentPublication[]).filter(post =>
      post && postKeys(post.platformPostId, post.url).length > 0);
    const byKey = new Map(posts.flatMap(post => postKeys(post.platformPostId, post.url).map(key => [key, post] as const)));
    for (const key of ["top_contents", "recent_contents", "sponsored_contents"]) {
      const previous = Array.isArray(fields.content[key]) ? fields.content[key] as unknown[] : [];
      const matched = new Set<CreatorRecentPublication>();
      const updated = previous.map(original => {
        const entry = object(original);
        const matching = postKeys(entry.external_id ?? entry.id, entry.url).map(id => byKey.get(id)).find(Boolean);
        if (!matching) return original;
        matched.add(matching);
        changed = true;
        return mergePost(entry, matching);
      });
      if (key === "recent_contents") {
        const additional = posts.filter(post => !matched.has(post)).map(post => mergePost({}, post));
        if (additional.length) changed = true;
        fields.content[key] = [...additional, ...updated];
      } else if (matched.size) fields.content[key] = updated;
    }
  }
  if (!changed) return { document, engagementRefreshed: false, refreshedAt: undefined };
  const extensions = engagementRefreshed ? {
    ...document.extensions,
    profile: { ...document.extensions.profile, metric_units: {
      ...object(document.extensions.profile.metric_units), engagement_rate: "percentage_points",
    } },
  } : document.extensions;
  return { document: { ...document, fields, extensions }, engagementRefreshed, refreshedAt: refresh.fetched_at };
}
