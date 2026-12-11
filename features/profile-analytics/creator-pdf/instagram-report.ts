export type Ranked = { name: string; pct: number };
export type Post = { thumbnail?: string; published: string; caption: string; hashtags: string[]; plays?: string | null; likes?: string | null; comments?: string | null; shares?: string | null; url?: string };
type PostGroup = { total: number; items: Post[] };
type Related = { handle: string; followers_display?: string; avatar?: string };
export type InstagramReport = {
  report: { snapshot_date: string; apify_refreshed_at?: string };
  profile: { name_latin: string; name_arabic?: string; handle: string; url?: string; bio?: string; avatar?: string;
    facts: { based_in?: string; age?: string; language?: string; gender?: string; account_type?: string }; };
  performance: { followers?: number; real_followers_pct?: number; engagement_rate_pct?: number; avg_reel_views?: number;
    avg_likes?: number; avg_likes_delta_prev_month?: number; avg_comments?: number; sponsored_posts_tagged?: number;
    avg_video_views?: number | null; pricing?: number | null; brand_safety?: boolean | null; };
  top_posts: PostGroup; recent_posts: PostGroup;
  monthly: { months: string[]; long_months?: string[]; followers: (number | null)[]; avg_likes: (number | null)[]; year?: number; };
  audience: { gender: { male?: number; female?: number }; age: { group: string; pct: number }[]; countries: Ranked[];
    cities: Ranked[]; languages: Ranked[]; interests: Ranked[]; brands: { name: string; affinity: number; logo?: string }[];
    follower_types: (Ranked & { color: string })[]; ethnicity: Ranked[]; language_note?: string; age_estimated?: boolean; };
  conversation: { hashtags: string[]; tagged_accounts: string[] };
  lookalikes: { audience: Related[]; creators: Related[] };
};

const escape = (input: unknown) => String(input ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
const humanNumber = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const missing = '<p class="fn missing">Not available in this snapshot.</p>';
const pct = (value?: number | null) => value == null ? "—" : value.toFixed(1) + "%";
export function compactReportCount(value?: number | null, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const divisor = value >= 1_000_000 ? 1_000_000 : value >= 1000 ? 1000 : 1;
  return divisor === 1 ? humanNumber.format(value) : Number((value / divisor).toFixed(digits)) + (divisor === 1000 ? "K" : "M");
}
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const reportDate = (value: string) => Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : "—";
const signed = (value: number) => (value < 0 ? "−" : "+") + humanNumber.format(Math.abs(value));
const number = (value?: number | null) => value == null ? "—" : humanNumber.format(value);
const width = (value: number) => Math.min(100, Math.max(0, value));
const pageNumber = (value: number) => String(value).padStart(2, "0");
const play = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3 2l5 3-5 3z" fill="currentColor"/></svg>';
const joinNames = (labels: string[]) => new Intl.ListFormat("en-GB").format(labels);
const initials = (name: string) => name.replace(/^@/, "").split(/\s+/).map(part => part[0]).slice(0, 2).join("").toUpperCase();
const fallbackStyles = `
.av .initials,.lav.initials,.missing-media{display:grid;place-items:center;background:var(--mist);color:var(--fa);font-family:GeistMono}
.av .initials,.missing-media{width:100%;height:100%}
.av .initials{border-radius:50%;font-size:18pt}
.lav.initials{font-size:5.6pt}
.missing-media svg{width:12pt;height:12pt}
.blg{font-family:GeistMono;font-size:7pt}
.tagged li,.who h1,.arname{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.who{min-width:0}.bio{max-height:2.9em;overflow:hidden}
`;

function head(page: string, title: string, subtitle: string) {
  return `<header class="sh"><div class="sh-l"><span class="sn">${page}</span><h2>${title}</h2></div><p>${escape(subtitle)}</p></header>`;
}

function bars(rows: Ranked[], max: number, brandLogos?: (string | undefined)[]) {
  if (!rows.length) return missing;
  return rows.map(({ name, pct: value }, index) => {
    const mark = brandLogos?.[index];
    const logo = brandLogos ? `<span class="blg">${mark ? `<img src="${escape(mark)}" alt="">` : escape(initials(name).slice(0, 1))}</span>` : "";
    return `<div class="br${index === 0 ? " lead" : ""}${brandLogos ? " wl" : ""}"><span class="bi">${index + 1}</span>${logo}<span class="bn">${escape(name)}</span><span class="bv">${brandLogos ? value.toFixed(2) : pct(value)}</span><span class="bt"><i style="width:${Math.max(0.8, width(value / max * 100)).toFixed(2)}%"></i></span></div>`;
  }).join("");
}

function chart(values: (number | null)[], months: string[], zeroBaseline: boolean) {
  const series = values.flatMap((value, index) => value == null ? [] : [{ value, month: months[index] ?? "" }]);
  if (series.length < 2) return '<p class="fn">Not enough history yet</p>';
  const min = Math.min(...series.map(point => point.value));
  const max = Math.max(...series.map(point => point.value));
  const stepTarget = Math.max(1, zeroBaseline ? max / 5 : (max - min) / 4);
  const magnitude = 10 ** Math.floor(Math.log10(stepTarget));
  const step = magnitude * ([1, 2, 2.5, 5, 10].find(scale => scale * magnitude >= stepTarget) ?? 10);
  const low = zeroBaseline ? 0 : Math.floor(min / step) * step;
  const high = Math.max(low + step, Math.ceil(max / step) * step);
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, index) => low + step * index);
  const x = (index: number) => (52 + 430 * index / (series.length - 1)).toFixed(1);
  const y = (value: number) => 12 + 292 * (1 - (value - low) / (high - low));
  const end = series.length - 1;
  const endX = Number(x(end));
  const endY = y(series[end].value);
  const points = series.map(({ value }, index) => `${x(index)},${y(value).toFixed(1)}`).join(" ");
  return `<svg viewBox="0 0 560 330" class="chart">
    ${ticks.map(tick => `<line x1="52" x2="490" y1="${y(tick).toFixed(1)}" y2="${y(tick).toFixed(1)}" class="gr"/><text x="42" y="${(y(tick) + 4).toFixed(1)}" class="ax" text-anchor="end">${!zeroBaseline && tick >= 1000 ? (tick / 1000).toFixed(1) + "K" : compactReportCount(tick, 1)}</text>`).join("")}
    ${series.map(({ month }, index) => `<text x="${x(index)}" y="324" class="ax${index === end ? " axb" : ""}" text-anchor="middle">${escape(month)}</text>`).join("")}
    <polygon points="52,304 ${points} ${x(end)},304" class="ar-f"/><polyline points="${points}" class="ln"/>
    ${series.slice(0, -1).map(({ value }, index) => `<circle cx="${x(index)}" cy="${y(value).toFixed(1)}" r="2.6" class="pt"/>`).join("")}
    <circle cx="${x(end)}" cy="${endY.toFixed(1)}" r="8" class="halo"/><circle cx="${x(end)}" cy="${endY.toFixed(1)}" r="4" class="pe"/><text x="${(endX + 12).toFixed(1)}" y="${(endY + 4.5).toFixed(1)}" class="el">${number(series[end].value)}</text></svg>`;
}

function postGroup(title: string, group: PostGroup, ordering: string, recent = false) {
  const posts = group.items.slice(0, 6);
  const hidden = posts.filter(post => post.likes == null).length;
  const hiddenLabel = recent && hidden ? ` · likes hidden on ${hidden === 2 ? "two" : hidden} post${hidden === 1 ? "" : "s"}` : "";
  const cards = posts.map((post, index) => {
    const link = escape(post.url);
    const thumbnail = `${post.thumbnail ? `<img src="${escape(post.thumbnail)}" alt="">` : `<span class="missing-media">${play}</span>`}<span class="rk">${index + 1}</span><span class="pl">${play}${escape(post.plays ?? "—")}</span>`;
    const caption = escape(post.caption);
    const tags = post.hashtags.map(tag => `<bdi>${escape(tag)}</bdi>`).join(" ");
    return `<article class="post">${link ? `<a class="thumb" href="${link}">${thumbnail}</a>` : `<div class="thumb">${thumbnail}</div>`}
      <div class="pm"><span class="date">${escape(post.published)}</span>${link ? `<a href="${link}" class="go">View post ↗</a>` : ""}</div>
      <p class="cap" dir="rtl">${caption}</p><span class="tags"${tags ? ' dir="rtl"' : ""}>${tags}</span>
      <dl class="ps">${(["plays", "likes", "comments", "shares"] as const).map(key => `<div><dt>${key[0].toUpperCase() + key.slice(1)}</dt><dd>${escape(post[key] ?? "—")}</dd></div>`).join("")}</dl></article>`;
  }).join("");
  return `<div class="mini-h mh2"><h3>${title}</h3><p>${posts.length} of ${group.total} · ${ordering}${hiddenLabel}</p></div><div class="posts">${cards || missing}</div>`;
}

function lookalikes(title: string, subtitle: string, results: Related[], extraClass = "") {
  const rows = results.slice(0, 30);
  return `<div class="mod${extraClass}"><div class="lah"><h4>${title}</h4><span class="ms">${subtitle} · ${rows.length} · follower counts</span></div>${rows.length ? `<ol class="la"${rows.length < 30 ? ` style="grid-template-rows:repeat(${Math.ceil(rows.length / 3)},auto)"` : ""}>${rows.map((row, index) => `<li><span class="li">${pageNumber(index + 1)}</span>${row.avatar ? `<img class="lav" src="${escape(row.avatar)}" alt="">` : `<span class="lav initials">${escape(initials(row.handle))}</span>`}<span class="lh">@${escape(row.handle)}</span><span class="lf">${escape(row.followers_display ?? "—")}</span></li>`).join("")}</ol>` : missing}</div>`;
}

export function renderInstagramReport(data: InstagramReport, css: string, logos: { color: string; white: string }) {
  const { profile, performance: p, audience: a, monthly: m } = data;
  const date = reportDate(data.report.snapshot_date);
  const handle = "@" + escape(profile.handle);
  const identity = (profile.url ? `<a class="handle" href="${escape(profile.url)}">${handle}</a>` : `<span class="handle">${handle}</span>`);
  const longMonths = m.long_months ?? m.months.map(month =>
    new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(new Date(month + " 1, 2020 00:00 UTC")));
  const prevMonth = longMonths.at(-2) ?? "the previous month";
  const overview = Math.max(a.gender.male ?? -1, a.gender.female ?? -1);
  const biggestAge = [...a.age].sort((left, right) => right.pct - left.pct)[0];
  const real = p.real_followers_pct;
  const kpis = [
    ["Followers", compactReportCount(p.followers, 1), real == null ? "" : pct(real) + " real followers"],
    ["Engagement rate", p.engagement_rate_pct == null ? "—" : p.engagement_rate_pct.toFixed(2) + "%", `Per post, ${date.split(" ").slice(0, 2).join(" ")} snapshot`],
    ["Avg. views per reel", compactReportCount(p.avg_reel_views), "Across sampled reels"],
    ["Avg. likes per post", compactReportCount(p.avg_likes), p.avg_likes_delta_prev_month == null ? "Per post" : signed(p.avg_likes_delta_prev_month) + " on " + prevMonth],
    ["Avg. comments per post", compactReportCount(p.avg_comments), "Per post"],
    ["Sponsored posts", p.sponsored_posts_tagged ? number(p.sponsored_posts_tagged) : "—", p.sponsored_posts_tagged ? "Tagged #ad, #sponsored or #paid" : "None tagged #ad, #sponsored or #paid"],
  ];
  const glance = [[a.countries[0]?.pct, a.countries[0] && "of followers are in " + a.countries[0].name], [biggestAge?.pct, biggestAge && "are aged " + biggestAge.group],
    [overview < 0 ? undefined : overview, "are " + (overview === a.gender.male ? "male" : "female")], [a.languages[0]?.pct, a.languages[0] && "speak " + a.languages[0].name]];
  const notes = [
    p.pricing == null && ["Pricing", "Not available for this snapshot. Actual fees depend on negotiation."],
    !p.brand_safety && ["Brand safety", "Not screened. Thinkway hasn’t verified safety data for this account, and continuous monitoring is off. Ask your workspace admin to enable it."],
    p.avg_video_views == null && ["Video views", "Average views per video aren’t reported. Reel views are shown above."],
  ].filter((entry): entry is string[] => Array.isArray(entry));
  const cover = `<div class="cover"><div class="cv-top"><img src="${escape(logos.white)}" class="cl" alt="Thinkway"><div class="cv-meta"><span>Creator report</span><span>Instagram · ${date}</span></div></div>
    <div class="cv-id"><div class="av">${profile.avatar ? `<img src="${escape(profile.avatar)}" alt="">` : `<span class="initials">${escape(initials(profile.name_latin))}</span>`}<i></i></div><div class="who"><h1>${escape(profile.name_latin)}</h1>
    ${profile.name_arabic ? `<div class="arname" dir="rtl">${escape(profile.name_arabic)}</div>` : ""}${identity}<p class="bio">${escape(profile.bio)}</p></div></div>
    <div class="facts">${([["Based in", "based_in"], ["Age", "age"], ["Language", "language"], ["Gender", "gender"], ["Account", "account_type"]] as const).map(([label, key]) => `<div><span>${label}</span><b>${escape(profile.facts[key] ?? "—")}</b></div>`).join("")}</div>
    <svg class="dots" viewBox="0 0 200 200" aria-hidden="true"><circle cx="78" cy="78" r="60" fill="none" stroke="rgba(255,255,255,.10)" stroke-width="1"/><circle cx="78" cy="78" r="38" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="1"/><circle cx="136" cy="136" r="11" fill="#0057FF"/></svg></div>
    <div class="sec"><div class="mini-h"><span class="sn">01</span><h3>Performance</h3><p>How the account performs per post, as measured by Phyllo.</p></div><div class="kpis">${kpis.map(([label, value, note], index) => `<div class="kpi${index === 0 ? " kpi-hero" : ""}"><span class="lab">${label}</span><b>${value}</b><small>${escape(note)}</small></div>`).join("")}</div></div>
    <div class="sec"><div class="mini-h"><h3>Audience at a glance</h3><p>Details on page 04.</p></div><div class="glance">${glance.map(([value, label]) => `<div class="gl"><b>${pct(typeof value === "number" ? value : undefined)}</b><span>${typeof value === "number" ? escape(label) : ""}</span></div>`).join("")}</div></div>
    ${notes.length ? `<div class="sec notes">${notes.map(([title, note]) => `<div class="note"><span class="dot"></span><div><b>${title}</b><p>${note}</p></div></div>`).join("")}</div>` : ""}`;

  const content = head("02", "Content", "Top and recent posts from the snapshot. Tap any post to open it.") +
    postGroup("Top posts", data.top_posts, "ranked by likes") + postGroup("Recent posts", data.recent_posts, "newest first", true);
  const charts = ([["Followers", "Total at month end", m.followers], ["Likes", "Average per post", m.avg_likes]] as const).map(([title, subtitle, values], index) => {
    const current = values.at(-1);
    const prev = values.at(-2);
    return `<div class="mod"><div class="mh"><div><h4>${title}</h4><span>${subtitle}</span></div><div class="big"><b>${number(current)}</b>${current != null && prev != null ? `<small><em class="up">${signed(current - prev)}</em> on ${escape(prevMonth)}</small>` : ""}</div></div>${chart(values, m.months, index === 1)}</div>`;
  }).join("");
  const firstMonth = longMonths[0];
  const lastMonth = longMonths.at(-1);
  const year = m.year ?? new Date(data.report.snapshot_date).getUTCFullYear();
  const growthCopy = firstMonth && lastMonth && firstMonth !== lastMonth ? `Monthly readings from ${firstMonth} to ${lastMonth} ${year}, and what the audience cares about.` : "Monthly readings and what the audience cares about.";
  const growth = head("03", "Growth and interests", growthCopy) + `<div class="g2">${charts}</div><div class="rule"></div><div class="g2">
    <div class="mod"><h4>What the audience posts about</h4><span class="ms">Share of followers · interests overlap, so shares can add up past 100%</span>${bars(a.interests.slice(0, 10), Math.max(40, ...a.interests.map(point => point.pct)))}</div>
    <div class="mod"><h4>Brands the audience follows</h4><span class="ms">Affinity weight, not a share of followers</span>${bars(a.brands.slice(0, 10).map(row => ({ name: row.name, pct: row.affinity })), Math.max(.14, ...a.brands.map(row => row.affinity)), a.brands.slice(0, 10).map(row => row.logo))}</div></div>`;

  const age = a.age.map(({ group, pct: value }) => {
    const peak = value === biggestAge?.pct && value > 0;
    const label = peak ? pct(value) : value < 1 ? "&lt;1%" : a.age_estimated ? `≈${value.toFixed(0)}%` : pct(value);
    return `<div class="col${peak ? " lead" : ""}"><span class="cv">${label}</span><div class="cb"><i style="height:${Math.max(biggestAge?.pct ? value / biggestAge.pct * 100 : 0, 1.2).toFixed(1)}%"></i></div><span class="cn">${escape(group)}</span></div>`;
  }).join("");
  const gender = a.gender;
  const ethnicity = a.ethnicity[0];
  const remaining = a.ethnicity.slice(1);
  const ethnicNote = remaining.length ? `The remaining ${pct(remaining.reduce((total, row) => total + row.pct, 0))} is split across ${joinNames(remaining.map(row => row.name))}.` : "";
  const ageNote = "Age shares other than 25–34 are read from the provider’s chart and rounded.";
  const audience = head("04", "Audience", "Who follows the account. Locations describe followers, not the creator.") + `<div class="g3"><div class="mod"><h4>Gender</h4>
    ${gender.male == null && gender.female == null ? missing : `<div class="split"><i style="width:${width(gender.male ?? 0)}%"></i><i style="width:${width(gender.female ?? 0)}%"></i></div>
    <div class="sl"><div><b>${pct(gender.male)}</b><span><em class="k1"></em>Male</span></div><div><b>${pct(gender.female)}</b><span><em class="k2"></em>Female</span></div></div>`}</div>
    <div class="mod span2"><h4>Age</h4><span class="ms">Share of followers by age group</span>${age ? `<div class="cols">${age}</div>` : missing}</div></div>
    <div class="rule"></div><div class="g3"><div class="mod"><h4>Countries</h4>${bars(a.countries.slice(0, 6), 100)}</div><div class="mod"><h4>Cities</h4>${bars(a.cities.slice(0, 6), Math.max(25, ...a.cities.map(row => row.pct)))}</div>
    <div class="mod"><h4>Languages</h4>${bars(a.languages.slice(0, 6), 100)}${a.language_note ? `<p class="fn">${escape(a.language_note)}</p>` : ""}</div></div>
    <div class="rule"></div><div class="g3"><div class="mod span2"><h4>Who the followers are</h4><span class="ms">Follower types, reported separately from the provider’s credibility score</span>
    ${a.follower_types.length ? `<div class="qbar">${a.follower_types.map(row => `<i style="width:${width(row.pct)}%;background:${escape(row.color)}"></i>`).join("")}</div><div class="qleg">${a.follower_types.map(row => `<div class="ql"><span class="sw" style="background:${escape(row.color)}"></span><b>${pct(row.pct)}</b><span>${escape(row.name)}</span></div>`).join("")}</div>` : missing}</div>
    <div class="mod"><h4>Ethnicity</h4><span class="ms">Inferred from public profile signals</span>${ethnicity ? `<div class="eth"><b>${pct(ethnicity.pct)}</b><span>${escape(ethnicity.name)}</span></div>${ethnicNote ? `<p class="fn">${escape(ethnicNote)}</p>` : ""}` : missing}</div></div>${a.age_estimated ? `<p class="fn">${ageNote}</p>` : ""}`;

  const { hashtags, tagged_accounts: tagged } = data.conversation;
  const conversation = head("05", "Conversation and lookalikes", "What the creator talks about, and accounts the provider links to this creator.") + `<div class="g3">
    <div class="mod"><h4>Most-used hashtags</h4><span class="ms">From the creator’s own captions</span>${hashtags.length ? `<div class="chips">${hashtags.slice(0, 15).map(tag => `<span class="chip" dir="auto">${escape(tag)}</span>`).join("")}</div>` : missing}</div>
    <div class="mod span2"><h4>Most-tagged accounts</h4><span class="ms">Mentions in the creator’s posts · ${tagged.length} accounts</span>${tagged.length ? `<ul class="tagged">${tagged.slice(0, 30).map(tag => `<li>@${escape(tag)}</li>`).join("")}</ul>` : missing}</div></div>
    <div class="rule"></div>${lookalikes("Creators with a similar audience", "Audience lookalikes", data.lookalikes.audience)}${lookalikes("Similar creators", "Creator lookalikes", data.lookalikes.creators, " mt")}
    <p class="fn fnb">Data from Phyllo for ${handle} on Instagram, saved ${date}. ${data.report.apify_refreshed_at ? "Available metrics and content refreshed from Apify on " + reportDate(data.report.apify_refreshed_at) + ". " : ""}${a.age_estimated ? ageNote + " " : ""}Viewing, sharing or exporting this report uses no credits.</p>`;

  const watermark = '<div class="grid" aria-hidden="true"></div><svg class="wm wm-r" viewBox="0 0 900 900" aria-hidden="true"><rect x="60" y="60" width="780" height="780" rx="190" class="wq"/><circle cx="300" cy="300" r="150" class="wc"/><circle cx="640" cy="640" r="66" class="wd"/></svg>';
  const classes = ["p-cover", "p-content", "", "p-aud", "p-int"];
  const pages = [cover, content, growth, audience, conversation].map((body, index) => `<section class="page ${classes[index]}">${watermark}${body}<footer><img src="${escape(logos.color)}" class="fl" alt="Thinkway"><span>${handle} · Instagram · Data from Phyllo, saved ${date}</span><span class="pg">${pageNumber(index + 1)} <i>/</i> 05</span></footer></section>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Thinkway · ${handle} · Instagram report</title><style>${css}${fallbackStyles}</style></head><body>${pages}</body></html>`;
}
