import { object, type AnalyticsDocument } from "@/lib/profile-analytics/normalize";
import { fullDistributionUnit, percentagePoints, readPercentUnit, type PercentUnit } from "../percent";
import { compactReportCount, reportDate, type InstagramReport, type Post, type Ranked } from "./instagram-report";

const asNumber = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : undefined;
const asText = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : undefined;
const list = (value: unknown) => Array.isArray(value) ? value : [];
const rows = (value: unknown) => list(value).map(object);
const ageLabel = (value: string) => value.replace(/(\d)\s*-\s*(\d)/g, "$1–$2");
const simpleTitle = (value: string) => value.replaceAll("_", " ").toLowerCase().replace(/\b\p{L}/gu, character => character.toUpperCase());
const roundOne = (value: number) => Math.round(value * 10) / 10;
const labels = { region: new Intl.DisplayNames(["en"], { type: "region" }), language: new Intl.DisplayNames(["en"], { type: "language" }) };

const brandFiles = new Map(Object.entries({
  apple: "apple", starbucks: "starbucks", adidas: "adidas", nike: "nike", carrefour: "carrefour",
  zara: "zara", "snap inc.": "snap", fifa: "fifa", playstation: "playstation", vodafone: "vodafone",
}));

function fullLabel(value: string, type: keyof typeof labels) {
  if (type === "region" ? !/^[A-Z]{2}$/i.test(value) : !/^[a-z]{2,3}(-[A-Z]{2})?$/i.test(value)) return value;
  try { return labels[type].of(value) ?? value; } catch { return value; }
}

function safeUrl(value: unknown, instagram = false) {
  const text = asText(value);
  if (!text) return undefined;
  try {
    const url = new URL(text);
    if (url.protocol === "https:" && !url.username && !url.password && (!instagram || /^(www\.)?instagram\.com$/i.test(url.hostname))) return url.href;
  } catch { /* Invalid snapshot link. */ }
}

function cleanText(value: string) {
  return value.replace(/\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[\uFE0F\u200D\u20E3]|[\uD800-\uDFFF]/gu, "")
    .replace(/\s+/g, " ").trim();
}

function points(value: unknown, nameFor?: (label: string) => string) {
  return rows(value).flatMap(row => {
    const name = asText(row.name ?? row.code ?? row.gender ?? row.age_range);
    const pct = asNumber(row.value);
    return name && pct != null && pct >= 0 ? [{ name: nameFor ? nameFor(name) : name, pct }] : [];
  });
}

function share(points: Ranked[], declared: unknown, fallback?: PercentUnit) {
  const unit = readPercentUnit(declared) ?? fullDistributionUnit(points.map(row => row.pct)) ?? fallback ?? "percentage_points";
  return points.map(row => ({ ...row, pct: percentagePoints(row.pct, unit) }));
}

const ranked = (entries: Ranked[]) => [...entries].sort((a, b) => b.pct - a.pct);

function groupAudience(value: unknown, key: string) {
  const values = new Map<string, number>();
  for (const row of rows(value)) {
    const name = asText(row[key]);
    const value = asNumber(row.value);
    if (name && value != null && value >= 0) values.set(name, (values.get(name) ?? 0) + value);
  }
  return [...values].map(([name, pct]) => ({ name, pct }));
}

function captions(post: Record<string, unknown>) {
  const original = cleanText(asText(post.title) ?? asText(post.description) ?? asText(post.caption) ?? "");
  const fromCaption = original.match(/#[\p{L}\p{M}\p{N}_]+/gu) ?? [];
  const tags = list(post.hashtags).flatMap(tag => {
    const value = asText(tag) ?? asText(object(tag).name);
    return value ? ["#" + value.replace(/^#/, "")] : [];
  });
  return { caption: original.replace(/#[\p{L}\p{M}\p{N}_]+/gu, "").replace(/\s+/g, " ").trim(), hashtags: [...new Set([...fromCaption, ...tags])] };
}

function content(value: unknown, recent: boolean) {
  const items = rows(value);
  const metric = (post: Record<string, unknown>, key: string) => {
    const engagement = object(post.engagement);
    return asNumber(engagement[key] ?? engagement[key + "_count"] ?? engagement[key + "s"] ?? engagement[key + "s_count"]);
  };
  const dates = (post: Record<string, unknown>) => Date.parse(asText(post.published_at) ?? "") || 0;
  items.sort((a, b) => recent ? dates(b) - dates(a) : (metric(b, "like") ?? -1) - (metric(a, "like") ?? -1));
  const mapPost = (post: Record<string, unknown>): Post => {
    const likes = metric(post, "like");
    return { ...captions(post), url: safeUrl(post.url, true), thumbnail: safeUrl(post.thumbnail_url),
      published: reportDate(asText(post.published_at) ?? ""), plays: compactReportCount(metric(post, "play") ?? metric(post, "view")),
      likes: post.is_likes_hidden === true || likes == null ? null : compactReportCount(likes),
      comments: compactReportCount(metric(post, "comment")), shares: compactReportCount(metric(post, "share")) };
  };
  return { total: items.length, items: items.slice(0, 6).map(mapPost) };
}

function tags(value: unknown, prefix: "#" | "@") {
  return list(value).flatMap(entry => {
    const name = asText(entry) ?? asText(object(entry).name ?? object(entry).platform_username);
    if (!name) return [];
    return [(prefix === "#" ? "#" : "") + name.replace(/^[#@]+/, "")];
  });
}

function similar(value: unknown) {
  return rows(value).flatMap(row => {
    const handle = asText(row.platform_username ?? row.username)?.replace(/^@/, "");
    return handle ? [{ handle, followers_display: compactReportCount(asNumber(row.follower_count ?? row.subscriber_count)),
      avatar: safeUrl(row.image_url) }] : [];
  }).slice(0, 30);
}

const shortMonth = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" });

export function instagramReportData(document: AnalyticsDocument, savedAt: string, handle: string): InstagramReport {
  const { identity, classification, performance, content: posts, growth, topics, audiences, relatedProfiles, estimates } = document.fields;
  const a = object(audiences.audience ?? audiences.root_audience);
  const countriesRaw = points(a.countries, label => fullLabel(label, "region"));
  const locationUnit = readPercentUnit(a.countries_unit) ?? fullDistributionUnit(countriesRaw.map(row => row.pct));
  const countries = ranked(share(countriesRaw, a.countries_unit, locationUnit));
  const cities = ranked(share(points(a.cities), a.cities_unit, locationUnit));
  const languages = ranked(share(points(a.languages, label => fullLabel(label, "language")), a.languages_unit, locationUnit));
  const smallLanguages = languages.slice(6).filter(row => roundOne(row.pct) === 0.1).map(row => row.name);
  const languageNote = smallLanguages.length ? "Also 0.1% each: " + smallLanguages.slice(0, 8).join(", ") + "." : undefined;
  const audienceGender = points(a.gender_distribution ?? audiences.gender_distribution);
  const gender = share(audienceGender.length ? audienceGender : groupAudience(a.gender_age_distribution, "gender"), a.gender_distribution_unit);
  const ageRaw = points(a.age_distribution);
  const age = share(ageRaw.length ? ageRaw : groupAudience(a.gender_age_distribution, "age_range"), a.age_distribution_unit ?? a.gender_age_distribution_unit)
    .map(row => ({ group: ageLabel(row.name), pct: row.pct }))
    .sort((left, right) => left.group.localeCompare(right.group, "en", { numeric: true })).slice(0, 6);
  const followerNames = ["Real", "Mass followers", "Suspicious", "Influencers"];
  const followerColors = ["#0057FF", "#9DB6F2", "#C9D2E3", "#0B0D12"];
  const followerPoints = share(points(a.follower_types), a.follower_types_unit);
  const followerTypes = followerNames.flatMap((name, index) => {
    const key = name.toLowerCase();
    const row = followerPoints.find(row => row.name.toLowerCase().replaceAll("_", " ").replace(/ followers$/, "") === key.replace(/ followers$/, ""));
    return row ? [{ name, pct: row.pct, color: followerColors[index] }] : [];
  });
  const brands = rows(a.brand_affinity).flatMap(row => {
    const name = asText(row.name);
    const affinity = asNumber(row.value);
    const local = name && brandFiles.get(name.toLowerCase());
    return name && affinity != null && affinity >= 0 ? [{ name, affinity, logo: local ? "/report-assets/audience-brands/" + local + ".png" : safeUrl(row.logo_url ?? row.image_url) }] : [];
  }).sort((left, right) => right.affinity - left.affinity);
  const interests = points(a.interests);
  const history = new Map(rows(growth.reputation_history).flatMap(row => {
    const month = asText(row.month);
    return month && /^\d{4}-\d{2}(?:-\d{2})?$/.test(month) ? [[month.slice(0, 7), row] as const] : [];
  }));
  const months = [...history.keys()].sort().slice(-12);
  const dates = months.map(month => new Date(month + "-01T00:00:00Z")).filter(date => Number.isFinite(date.getTime()));
  const followers = months.map(month => asNumber(history.get(month)?.follower_count) ?? null);
  const likes = months.map(month => asNumber(history.get(month)?.average_likes) ?? null);
  const previousLikes = likes.at(-2);
  const currentLikes = likes.at(-1);
  const displayName = cleanText(asText(identity.full_name) ?? handle);
  const fragments = displayName.split(/\s+(?:[-–—]|\|)\s+/).filter(Boolean);
  const arabic = fragments.find(name => /\p{Script=Arabic}/u.test(name));
  const lastName = fragments.find(name => !/\p{Script=Arabic}/u.test(name));
  const creatorLocation = object(identity.location);
  const related = document.extensions.profile;
  const engagement = asNumber(performance.engagement_rate);
  const units = object(related.metric_units);
  return {
    report: { snapshot_date: savedAt },
    profile: { name_latin: lastName ?? displayName, name_arabic: lastName ? arabic : undefined, handle, url: safeUrl(identity.url, true),
      bio: cleanText(asText(identity.introduction ?? identity.biography) ?? "").replace(/\s*[•|]\s*/g, " · ").replace(/(?:\s*·)+$/, "").slice(0, 160),
      avatar: safeUrl(identity.image_url),
      facts: { based_in: asText(creatorLocation.country ?? creatorLocation.city), age: ageLabel(asText(classification.age_group) ?? "—"),
        language: asText(classification.language) && fullLabel(String(classification.language).toLowerCase(), "language"),
        gender: asText(classification.gender) && simpleTitle(String(classification.gender)),
        account_type: asText(classification.platform_account_type) && simpleTitle(String(classification.platform_account_type)) } },
    performance: { followers: asNumber(performance.follower_count), real_followers_pct: followerTypes[0]?.name === "Real" ? followerTypes[0].pct : undefined,
      engagement_rate_pct: engagement == null ? undefined : percentagePoints(engagement, readPercentUnit(units.engagement_rate ?? related.engagement_rate_unit) ?? "percentage_points"),
      avg_reel_views: asNumber(performance.average_reels_views), avg_likes: asNumber(performance.average_likes),
      avg_likes_delta_prev_month: previousLikes != null && currentLikes != null ? currentLikes - previousLikes : undefined,
      avg_comments: asNumber(performance.average_comments), sponsored_posts_tagged: Array.isArray(posts.sponsored_contents) ? posts.sponsored_contents.length : undefined,
      avg_video_views: asNumber(performance.average_views), pricing: asNumber(estimates.base_rate ?? object(estimates.pricing).base_rate), brand_safety: null },
    top_posts: content(posts.top_contents, false), recent_posts: content(posts.recent_contents, true),
    monthly: { months: dates.map(date => shortMonth.format(date)), long_months: dates.map(date => longMonth.format(date)), followers, avg_likes: likes, year: dates.at(-1)?.getUTCFullYear() },
    audience: { gender: { male: gender.find(row => /^male$/i.test(row.name))?.pct, female: gender.find(row => /^female$/i.test(row.name))?.pct },
      age, countries, cities, languages, language_note: languageNote, follower_types: followerTypes,
      ethnicity: ranked(share(points(a.ethnicities, label => label.replaceAll("_", " ").replace(/\s*\/\s*/g, " / ")), a.ethnicities_unit, locationUnit)),
      interests: ranked(share(interests, a.interests_unit, interests.some(row => row.pct > 1) ? "percentage_points" : "fraction")), brands },
    conversation: { hashtags: tags(topics.top_hashtags, "#"), tagged_accounts: tags(topics.top_mentions, "@") },
    lookalikes: { audience: similar(a.lookalikes), creators: similar(relatedProfiles.lookalikes) },
  };
}
