type FacebookAccount = {
  follower_count: number | null;
  following_count: number | null;
  engagement_rate: number | null;
  avg_views: number | null;
  avg_likes: number | null;
  avg_comments: number | null;
  posts_count: number | null;
  metrics_source: string | null;
  metrics_last_synced_at: string | null;
  metrics_is_manual_override: boolean;
};

export function savedFacebookMetrics(account: FacebookAccount) {
  const trustedZero = account.metrics_is_manual_override
    || account.metrics_source === "manual" || account.metrics_source === "synced";
  const fields = {
    followers: account.follower_count,
    following: account.following_count,
    posts: account.posts_count,
    average_views: account.avg_views,
    average_likes: account.avg_likes,
    average_comments: account.avg_comments,
    engagement_rate: account.engagement_rate,
  };
  const entries = Object.entries(fields)
    .filter(([, value]) => typeof value === "number" && Number.isFinite(value) && (value > 0 || (value === 0 && trustedZero)));
  return entries.length ? { values: Object.fromEntries(entries), savedAt: account.metrics_last_synced_at } : null;
}