import type { CSSProperties, ReactNode } from "react";
import { BadgeCheck, ChevronRight, Image as ImageIcon } from "lucide-react";

import { PlatformIcon } from "@/lib/performance/platform-icon";
import { object, type AnalyticsDocument } from "@/lib/profile-analytics/normalize";
import { AudienceTabs } from "./audience-tabs";
import { AvatarImage, ContentRail, ReportNavigation, ReportTooltip } from "./report-controls";
import { PrintHeader } from "./creator-report";
import { DonutInspector } from "./chart-inspector";
import { Columns, DistributionDonut, FollowerTypes, formatMetric, formatPoint, groupPoints, HistoryLine, number, PriceChart, RankedBars, rankPoints, reportPercent, sharePoints, toPoints } from "./report-charts";
import styles from "./report.module.css";
import { fullDistributionUnit, percentagePoints, readPercentUnit } from "./percent";

const sections = [
  ["performance", "Performance"],
  ["content", "Content"],
  ["growth", "Growth and interests"],
  ["audience", "Audience"],
  ["conversation", "Conversation and lookalikes"],
] as const;

const factsLabels = ["Based in", "Age", "Language", "Gender", "Account"] as const;
const contentNames: Record<string, string> = { top_contents: "Top content", recent_contents: "Recent content", sponsored_contents: "Sponsored content" };
const averages = [
  ["average_likes", "Average likes per post"], ["average_comments", "Average comments per post"],
  ["average_views", "Average views per video"], ["average_reels_views", "Average views per reel"],
] as const;
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function safeLink(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function displayDate(value: unknown) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return null;
  return dateFormat.format(new Date(value));
}

export function ReportFreshness({ savedAt, asOf }: { savedAt?: string | null; asOf: number }) {
  const date = displayDate(savedAt);
  if (!date || !savedAt) return null;
  const days = Math.max(0, Math.floor((asOf - Date.parse(savedAt)) / 86_400_000));
  return <time className={styles.freshness} dateTime={savedAt}>
    Saved report from {date}{days === 0 ? "" : ", " + days + (days === 1 ? " day old" : " days old")}
  </time>;
}

function humanize(value: string) {
  return value.replaceAll("_"," ").replace(/^./, first => first.toUpperCase());
}

const privateFields = /^(?:contacts?|contact_details|contact_links|contact_email|contact_phone|email_addresses?|e_?mails?|phone_numbers?|phones?|mobile_numbers?|whatsapp|access_token|refresh_token|client_secret|api_key)$/i;

function DataValue({ value, allowPrivate = false }: { value: unknown; allowPrivate?: boolean }) {
  if (value == null) return <span className={styles.caption}>Unavailable</span>;
  if (typeof value === "number") return new Intl.NumberFormat("en", { maximumSignificantDigits: 17 }).format(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string") {
    const url = safeLink(value);
    return url ? <a href={url} target="_blank" rel="noreferrer">Open link</a> : value;
  }
  if (Array.isArray(value)) return value.length ? <ul>{value.map((item,index) => <li key={index}><DataValue value={item} allowPrivate={allowPrivate} /></li>)}</ul> : "No entries";
  return <dl className={styles.fields}>{Object.entries(object(value)).filter(([key]) => allowPrivate || !privateFields.test(key)).map(([key,entry]) =>
    <div key={key}><dt>{humanize(key)}</dt><dd><DataValue value={entry} allowPrivate={allowPrivate} /></dd></div>)}</dl>;
}

const appendixGroups = [
  ["Profile and account", "identity", "classification"],
  ["Performance and engagement", "performance", "livestream"],
  ["Growth history", "growth"],
  ["Creator interests and tags", "topics"],
  ["Followers, likers and audience quality", "audiences"],
  ["Pricing and commerce estimates", "estimates"],
  ["Content and sponsored posts", "content"],
  ["Similar creators", "relatedProfiles"],
] as const;

function ProviderAppendix({ fields }: { fields: AnalyticsDocument["fields"] }) {
  return <details className={styles.details + " " + styles.providerAppendix}>
    <summary>Additional saved analytics</summary>
    <p className={styles.caption}>Values use the original provider units. Leave this section open to include it in the PDF.</p>
    {appendixGroups.map(([title, ...groups]) => {
      const entries = groups.flatMap(group => Object.entries(fields[group] ?? {})).filter(([, value]) => value != null);
      return entries.length > 0 && <article key={title}>
        <h3>{title}</h3><DataValue value={Object.fromEntries(entries)} />
      </article>;
    })}
  </details>;
}

export function SavedFacebookProfile({ name, handle, values, savedAt, actions }: {
  name: string;
  handle: string;
  values: Record<string, number | null>;
  savedAt: string | null;
  actions?: ReactNode;
}) {
  const date = displayDate(savedAt);
  const primary = [["followers", "Followers"], ["engagement_rate", "Engagement rate"], ["posts", "Posts"]] as const;
  const secondary = [["average_likes", "Average likes per post"], ["average_comments", "Average comments per post"],
    ["average_views", "Average views per video"], ["following", "Following"]] as const;
  const hasSecondary = secondary.some(([key]) => values[key] != null);
  return <section className={styles.report} data-profile-analytics-report>
    <header className={styles.hero}>
      <PrintHeader platform="Facebook" date={date} />
      <div className={styles.identity}>
        <div className={styles.identityPerson}><Avatar url={null} name={name} platform="facebook" size="hero" />
          <div className={styles.identityText}><h1>{name}</h1>
            <div className={styles.handleRow}><span><PlatformIcon platform="facebook" size="xs" variant="logo" />
              {handle ? "@" + handle : "Facebook"}</span></div>
          </div>
        </div>
        <div className={styles.headerActions}>{actions}</div>
      </div>
    </header>
    <section className={styles.section}>
      <div className={styles.sectionHeading}><h2>Saved profile metrics</h2>
        <p>Metrics stored in Thinkway{date && " · " + date}</p></div>
      <div className={styles.leadMetrics}>{primary.map(([key, label]) => {
        const value = values[key];
        return <div className={styles.metric} key={key}><span>{label}</span>
          <strong data-missing={!number(value)} title={number(value) ? formatPoint(value) : undefined}>
            {key === "engagement_rate" && number(value) ? reportPercent(value, 2) : formatMetric(value)}
          </strong></div>;
      })}</div>
      {hasSecondary && <div className={styles.secondaryMetrics}>{secondary.map(([key, label]) => {
        const value = values[key];
        return <div className={styles.metric} key={key}><span>{label}</span>
          <strong data-missing={!number(value)} title={number(value) ? formatPoint(value) : undefined}>{formatMetric(value)}</strong></div>;
      })}</div>}
    </section>
    <footer className={styles.footer}>Thinkway account metrics{handle && " for @" + handle} on Facebook. Viewing, sharing or exporting this report uses no credits.</footer>
  </section>;
}

function Panel({ title, description, children, small = false }: { title: ReactNode; description?: string; children: ReactNode; small?: boolean }) {
  return <article className={styles.panel}><h3 className={small ? styles.smallTitle : undefined}>{title}</h3>
    {description && <p className={styles.caption}>{description}</p>}{children}</article>;
}

const audienceBrandMarks: Record<string, string> = {
  adidas: "adidas", apple: "apple", carrefour: "carrefour", fifa: "fifa",
  nike: "nike", playstation: "playstation", "snap inc": "snap",
  starbucks: "starbucks", vodafone: "vodafone", zara: "zara",
};

function AudienceBrandLogos({ brands }: { brands: ReturnType<typeof toPoints> }) {
  const visible = rankPoints(brands).filter(({ label }) => !/^others?$/i.test(label)).slice(0, 10);
  if (!visible.length) return null;
  return <div data-audience-brand-logos>
    <link rel="stylesheet" href="/report-assets/audience-brands/gallery.css" precedence="analytics" />
    <Panel title="Audience brand logos" small>
      <ul>
        {visible.map(({ label }, index) => {
          const mark = audienceBrandMarks[label.trim().toLowerCase().replace(/\.$/, "")];
          const initials = label.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
          return <li key={label + index}>
            <span data-brand-avatar aria-hidden="true">
              {typeof mark === "string" ? <img src={"/report-assets/audience-brands/" + mark + ".png"} alt="" /> : initials}
            </span>
            <span>{label}</span>
          </li>;
        })}
      </ul>
    </Panel>
  </div>;
}

function ReportSection({ id, title, caption, children }: { id: string; title: string; caption: string; children: ReactNode }) {
  return <section id={id} className={styles.section} data-report-section>
    <div className={styles.sectionHeading} data-report-section-heading><h2>{title}</h2><p>{caption}</p></div>{children}
  </section>;
}

function Avatar({ url, name, platform, size }: { url: string | null; name: string; platform: string; size: "hero" | "compact" | "post" | "related" }) {
  const initials = name.replace(/^@/,"").split(/\s+/).filter(Boolean).slice(0, 2);
  return <span className={styles.avatar} data-size={size} aria-hidden="true">
    <span>{(initials.length === 1 ? initials[0].slice(0, 2) : initials.map(part => part[0]).join("")).toUpperCase()}</span>
    {url && <AvatarImage url={url} />}
    {size === "hero" && <svg className={styles.avatarRing} viewBox="0 0 96 96"><circle cx="48" cy="48" r="46" pathLength="1" /></svg>}
    {size !== "post" && <span className={styles.platformBadge}><ReportPlatformMark platform={platform} /></span>}
  </span>;
}

function ReportPlatformMark({ platform }: { platform: string }) {
  if (platform !== "instagram") return <PlatformIcon platform={platform} variant="logo" size="xs" className={styles.platformMark} />;
  return <svg className={styles.platformMark} viewBox="0 0 24 24" fill="none" stroke="#E1306C" strokeWidth="2" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.5" cy="6.8" r="1.1" fill="#E1306C" stroke="none" />
  </svg>;
}

function ContentGroup({ name, rows, avatar, creatorName, platform }: { name: string; rows: unknown; avatar: string | null; creatorName: string; platform: string }) {
  const items = Array.isArray(rows) ? rows.map(object) : [];
  if (!items.length) return null;
  return <ContentRail title={contentNames[name]} count={items.length}>{items.map((item,index) => {
    const image = safeLink(item.thumbnail_url);
    const link = safeLink(item.url);
    const caption = [item.title, item.description, item.caption].find(value => typeof value === "string" && value.trim()) as string | undefined;
    const date = displayDate(item.published_at);
    const engagement = object(item.engagement);
    const contentType = item.content_type ?? item.type;
    const kind = typeof contentType === "string" ? humanize(contentType.toLowerCase()) : null;
    const card = <>
      <div className={styles.thumbnail}>
        <span className={styles.thumbnailFallback}><ImageIcon aria-hidden="true" size={18} />Preview unavailable</span>
        {image && <AvatarImage url={image} thumbnail={index < 6 ? "eager" : "lazy"} />}
        <span className={styles.postRank}>{index + 1}</span>{kind && <span className={styles.postKind}>{kind}</span>}
      </div>
      <div className={styles.contentBody}>
        <div className={styles.postMeta}><Avatar name={creatorName} url={avatar} platform={platform} size="post" />
        <span>{date ? <time dateTime={String(item.published_at)}>{date}</time> : "—"}</span>
        <ReportPlatformMark platform={platform} /></div>
        <p className={styles.postCaption} data-missing={!caption}>{caption ?? "No caption"}</p>
        <div className={styles.contentMetrics}>{Object.entries(engagement).flatMap(([key,value]) =>
          number(value) ? [<span key={key} title={formatPoint(value)}><b>{formatMetric(value)}</b> {key.replace(/_count$/, "").replaceAll("_", " ")}</span>] : [])}</div>
        {link && <span className={styles.printPostLink}>View original post <span aria-hidden="true">↗</span></span>}
      </div>
    </>;
    return link ? <a className={styles.contentCard} key={index} href={link} target="_blank" rel="noreferrer">{card}</a>
      : <article className={styles.contentCard} key={index}>{card}</article>;
  })}</ContentRail>;
}

function TopicChips({ title, description, values, prefix }: { title: string; description: string; values: unknown; prefix: "#" | "@" }) {
  const chips = Array.isArray(values) ? values.flatMap(value => {
    const entry = object(value);
    const name = typeof value === "string" ? value : entry.name;
    return typeof name === "string" && name.trim() ? [{ name: prefix + name.replace(/^[#@]+/, ""), href: safeLink(entry.url) }] : [];
  }) : [];
  return <Panel title={title} description={description} small>
    {chips.length ? <ul className={styles.chips}>{chips.map(({name,href},index) => <li key={index} data-tag={prefix === "#"}>
      {href && prefix === "@" ? <a href={href} target="_blank" rel="noreferrer">{name}</a> : name}</li>)}</ul> : <p className={styles.empty}>No entries available.</p>}
  </Panel>;
}

function RelatedProfiles({ title, description, data, platform, links }: {
  title: string; description: string; data: unknown; platform: string; links: Record<string, string>;
}) {
  const profiles = (Array.isArray(data) ? data : []).map(object).flatMap(profile => {
    const handle = profile.platform_username ?? profile.username;
    if (typeof handle !== "string" || !handle.trim()) return [];
    const key = handle.replace(/^@/, "");
    return [{ key, image: safeLink(profile.image_url), url: safeLink(profile.url), size: profile.follower_count ?? profile.subscriber_count, isSubscriber: profile.follower_count == null }];
  });
  return <Panel title={title} description={description} small>
    {profiles.length ? <ul className={styles.relatedList}>{profiles.map(({key,image,url,size,isSubscriber},index) => {
      const internal = links[key.toLowerCase()];
      const href = internal ?? url;
      const row = <><Avatar url={image} name={"@" + key} platform={platform} size="related" />
        <strong>@{key}</strong>{number(size) && <small title={formatPoint(size)}>{formatMetric(size)} {isSubscriber ? "subscribers" : "followers"}</small>}
        {href && <ChevronRight aria-hidden="true" size={16} />}</>;
      return <li key={index}>{href ? <a className={styles.related} href={href} target={internal ? undefined : "_blank"} rel={internal ? undefined : "noreferrer"}>{row}</a> : <div className={styles.related}>{row}</div>}</li>;
    })}</ul> : <p className={styles.empty}>No similar creators were supplied for this snapshot.</p>}
  </Panel>;
}

function CommentAnalysis({ classification }: { classification: unknown }) {
  const summary = object(classification);
  const sentiment = object(summary.sentiment);
  const counts = [sentiment.positive, sentiment.neutral, sentiment.negative];
  const classified = summary.classified_count;
  if (!Array.isArray(summary.classified_comments) && !(number(classified) && classified > 0 && counts.every(number))) {
    return <article className={styles.unavailable} data-skip-print><h3>Comment analysis isn’t in this report</h3>
      <p>Purchase intent and sentiment need individually classified comments. Aggregate comment counts can’t produce them, so nothing is estimated here.</p></article>;
  }

  const commentRows = Array.isArray(summary.classified_comments) ? summary.classified_comments.map(object)
    .filter(row => row.sentiment === "positive" || row.sentiment === "neutral" || row.sentiment === "negative") : null;
  const total = commentRows?.length ?? classified;
  if (!number(total) || total <= 0) return <p className={styles.unavailable} data-skip-print>No individually classified comments were supplied.</p>;
  const points = ["Positive", "Neutral", "Negative"].map((label,i) => {
    const count = commentRows?.filter(row => row.sentiment === label.toLowerCase()).length ?? counts[i];
    const value = number(count) ? count / total * 100 : 0;
    return { label, value, count: number(count) ? count : undefined, displayValue: reportPercent(value, 2) };
  });
  const intent = commentRows?.every(row => typeof row.purchase_intent === "boolean")
    ? commentRows.filter(row => row.purchase_intent === true).length : summary.purchase_intent_count;
  const date = displayDate(summary.classified_at);
  return <article className={styles.panel}>
    <div className={styles.panelHead}><div><h3>Comment analysis</h3><p className={styles.caption}>
      {formatPoint(total)} comments across the creator’s most relevant posts{date && ", classified on " + date}.
      {total < 100 && " A small sample, so read it as a signal."}</p></div>
      <ReportTooltip title="How comments are classified" label="How comments are classified" text="How it’s measured">Each comment is checked for relevance to the post, its sentiment, and whether it shows intent to buy. Counts come from individually classified comments only.</ReportTooltip>
    </div>
    <div className={styles.columnsTwo}>
      <div className={styles.intent}>{number(intent) && intent >= 0 && intent <= total &&
        <DonutInspector title="Intent to buy" centerOnly center={{ value: intent + " of " + total, label: "comments" }}
          slices={[{ label: "Comments", value: intent / total * 100, displayValue: "", color: "var(--blue)" }]} />}
        <div><h4>Intent to buy</h4><p className={styles.caption}>
          {number(intent) ? "Comments where someone said they want the product or service." + (intent === 0 ? " None did." : "") : "Purchase intent was not supplied."}</p></div>
      </div>
      <DistributionDonut title="Audience sentiment" points={points} />
    </div>
  </article>;
}

export function AnalyticsReport({ document, sectionPrefix, accountLabel, platform, platformLabel, savedAt, apifyUpdatedAt, apifyEngagement, allowContact, actions, relatedLinks = {} }: {
  document: AnalyticsDocument; sectionPrefix: string; accountLabel: string; platform: string; platformLabel: string; savedAt?: string;
  apifyUpdatedAt?: string; apifyEngagement?: boolean; allowContact: boolean; actions?: ReactNode; relatedLinks?: Record<string, string>;
}) {
  const sectionId = (section: string) => section + "-" + sectionPrefix;
  const { metadata, fields, extensions } = document;
  const identity = fields.identity;
  const gmv = fields.estimates.creator_gmv ?? extensions.profile.creator_gmv;
  const classification = fields.classification;
  const performance = fields.performance;
  const audience = object(fields.audiences.audience ?? fields.audiences.root_audience);
  const avatar = safeLink(identity.image_url);
  const profileUrl = safeLink(identity.url);
  const name = typeof identity.full_name === "string" && identity.full_name.trim() ? identity.full_name : accountLabel;
  const username = typeof identity.platform_username === "string" ? identity.platform_username.replace(/^@/,"") : "";
  const location = object(identity.location);
  const bio = identity.introduction || identity.biography;
  const facts = [[location.city,location.country].filter(value => typeof value === "string" && value.trim()).join(", "),
    classification.age_group, classification.language, classification.gender, classification.platform_account_type];
  const stamp = savedAt || metadata.generatedAt;
  const date = displayDate(stamp);

  const units = object(extensions.profile.metric_units);
  const gender = toPoints(audience.gender_distribution ?? fields.audiences.gender_distribution);
  const joint = audience.gender_age_distribution;
  const countryPoints = toPoints(audience.countries);
  const countryUnit = readPercentUnit(audience.countries_unit) ?? fullDistributionUnit(countryPoints.map(point => point.value));
  const interests = toPoints(audience.interests);
  const audienceBrands = toPoints(audience.brand_affinity);
  const followerTypes = sharePoints(toPoints(audience.follower_types), { unit: audience.follower_types_unit, full: true });
  const real = followerTypes.find(point => /^real(?:[ _]followers)?$/i.test(point.label));
  const followerMetric = performance.follower_count == null && performance.subscriber_count != null ? "subscriber_count" : "follower_count";
  const engagement = performance.engagement_rate;
  const sponsored = performance.sponsored_posts_performance;
  const benchmark = extensions.profile.engagement_rate_median ?? object(performance.is_median).value;
  const benchmarkPoints = number(benchmark) ? percentagePoints(benchmark, readPercentUnit(units.engagement_rate_median) ?? "percentage_points") : null;
  const engagementPoints = number(engagement) ? percentagePoints(engagement, readPercentUnit(units.engagement_rate ?? extensions.profile.engagement_rate_unit) ?? "percentage_points") : null;
  const medianDelta = !apifyEngagement && engagementPoints !== null && benchmarkPoints !== null && benchmarkPoints > 0 ? (engagementPoints / benchmarkPoints - 1) * 100 : null;
  const verified = identity.is_verified === true;
  const fullPrint = Array.isArray(fields.content.top_contents) && fields.content.top_contents.length >= 6
    && interests.length >= 10 && audienceBrands.length >= 10;

  return <div className={styles.report} data-profile-analytics-report data-print-full={fullPrint}>
    <header className={styles.hero} data-report-cover>
      <PrintHeader platform={platformLabel} date={date} provider="Phyllo" />
      <div data-report-cover-brand>
        <img src="/tw-logo-dark.png" alt="Thinkway" />
        <span>{platformLabel}{date && " · " + date}</span>
      </div>
      <div className={styles.identity} data-report-cover-identity>
        <div className={styles.identityPerson} data-report-cover-person><Avatar url={avatar} name={name} platform={platform} size="hero" />
          <div className={styles.identityText}><h1>{name}{verified && <BadgeCheck aria-label="Verified account" size={20} />}</h1>
            <div className={styles.handleRow}>{username && (profileUrl ?
              <a href={profileUrl} target="_blank" rel="noreferrer"><ReportPlatformMark platform={platform} />@{username}</a> :
              <span><ReportPlatformMark platform={platform} />@{username}</span>)}
              {typeof bio === "string" && bio.trim() && <p>{bio}</p>}</div>
          </div>
        </div>
        <div className={styles.headerActions}>{actions}</div>
      </div>
      {facts.some(value => typeof value === "string" && value.trim()) && <dl className={styles.facts} data-report-cover-facts>{facts.map((value,i) =>
        typeof value === "string" && value.trim() && <div key={i}><dt>{factsLabels[i]}</dt><dd>{humanize(value)}</dd></div>)}</dl>}
    </header>

    <ReportNavigation sections={sections.map(([id, title]) => [sectionId(id), title] as const)} name={name} avatar={
      <><Avatar url={avatar} name={name} platform={platform} size="compact" />{verified && <BadgeCheck className={styles.compactVerified} size={15} />}</>} />

    <ReportSection id={sectionId("performance")} title="Performance" caption={apifyUpdatedAt ? "Phyllo analytics with newer account metrics where Apify returned them." : date ? "How the account performs per post, measured by Phyllo on the " + date.replace(/ [0-9]{4}$/, "") + " snapshot." : "How the account performs per post, measured by Phyllo."}>
      <div className={styles.leadMetrics} data-report-lead-metrics>
        <div className={styles.metric}><span>{followerMetric === "follower_count" ? "Followers" : "Subscribers"}</span>
          <strong title={number(performance[followerMetric]) ? formatPoint(performance[followerMetric]) : undefined}>{formatMetric(performance[followerMetric])}</strong>
          {real && <><div className={styles.followerMeter} role="img" aria-label={real.displayValue + " real followers"}>
            <i style={{ "--fill": Math.min(real.value, 100) + "%" } as CSSProperties} /></div><p className={styles.caption}>{real.displayValue} real followers</p></>}
        </div>
        <div className={styles.metric}><span>Engagement rate <ReportTooltip title="Engagement rate" label="How engagement rate is measured">{apifyEngagement
          ? "The latest available engagement rate from the Apify refresh."
          : "The engagement rate reported by Phyllo for this snapshot. It can exceed 100%."}</ReportTooltip></span>
          <strong data-missing={engagementPoints == null} aria-label={engagementPoints == null ? "Not available" : undefined}>{engagementPoints == null ? "—" : reportPercent(engagementPoints, 2)}</strong>
          {medianDelta != null && <div className={styles.median}><span className={styles.medianPill}>{reportPercent(Math.abs(medianDelta))} {medianDelta < 0 ? "below" : "above"} the median</span>
            <ReportTooltip title="Median comparison" label="About the median comparison">Compared with the median of similarly sized {platformLabel} accounts in the same provider dataset.</ReportTooltip></div>}
        </div>
        <div className={styles.metric} data-unavailable={!number(sponsored)}><span>Sponsored post performance
          <ReportTooltip title="Sponsored post performance" label="How sponsored performance is measured">Engagement on posts tagged #ad, #sponsored or #paid, divided by engagement on the creator’s other posts. 50% would mean sponsored posts perform half as well.</ReportTooltip></span>
          <strong data-missing={!number(sponsored)} aria-label={!number(sponsored) ? "Not available" : undefined}>{number(sponsored) ? reportPercent(percentagePoints(sponsored, readPercentUnit(units.sponsored_posts_performance ?? extensions.profile.sponsored_posts_performance_unit) ?? "percentage_points"), 2) : "—"}</strong>
          {!number(sponsored) && <p className={styles.caption}>No posts tagged #ad, #sponsored or #paid in this snapshot.</p>}
        </div>
      </div>
      <div className={styles.secondaryMetrics}>{averages.map(([key,title]) => {
        const value = performance[key];
        return <div className={styles.metric} key={key}><span>{title}</span>
          <strong data-missing={!number(value)} title={number(value) ? formatPoint(value) : undefined}>{formatMetric(value)}</strong></div>;
      })}</div>
      <details className={styles.details} data-report-estimates id={sectionId("estimates")} open>
        <summary>Price and safety</summary>
        <PriceChart pricing={fields.estimates.pricing ?? extensions.profile.pricing} explanations={fields.estimates.pricing_explanations ?? extensions.profile.pricing_explanations} />
        {gmv != null && <article className={styles.panel}><h3>Estimated creator sales volume</h3><DataValue value={gmv} /></article>}
        <aside data-report-safety className={styles.unavailable + " " + styles.safety}>
          <div><h3>Brand safety screening isn’t in this report</h3><p>Thinkway hasn’t verified access to safety data for this account. Continuous monitoring is off.</p></div>
        </aside>
      </details>
    </ReportSection>

    <ReportSection id={sectionId("content")} title="Content" caption="Top and recent posts from the saved report. Open a post to view it on the platform.">
      {Object.keys(contentNames).map(key => <ContentGroup key={key} name={key} rows={fields.content[key]} avatar={avatar} creatorName={name} platform={platform} />)}
      {!Object.values(fields.content).some(value => Array.isArray(value) && value.length) && <p className={styles.unavailable}>Content is unavailable for this snapshot.</p>}
      <div className={styles.comments}><CommentAnalysis classification={extensions.profile.comment_analysis ?? extensions.root.comment_analysis} /></div>
    </ReportSection>

    <ReportSection id={sectionId("growth")} title="Growth and interests" caption="Monthly readings. Hover, tap or use the arrow keys to read a month.">
      <div className={styles.columnsTwo}>
        <HistoryLine label={followerMetric === "follower_count" ? "Followers" : "Subscribers"} history={fields.growth.reputation_history} metric={followerMetric} />
        <HistoryLine label="Likes" history={fields.growth.reputation_history} metric="average_likes" />
      </div>
      <div className={styles.columnsTwo}>
        <Panel title="What the audience posts about" description="People hold several interests, so shares overlap and can add up past 100%" small>
          <RankedBars title="Audience interests" amber points={sharePoints(interests, { unit: audience.interests_unit, fallback: interests.some(point => point.value > 1) ? "percentage_points" : "fraction" })} /></Panel>
        <Panel title={<>Brands the audience follows <ReportTooltip title="Brand affinity" label="About brand affinity">Based on brand mentions in captions, hashtags and mentions, weighted by location. It is an index, not a percentage of followers.</ReportTooltip></>} description="Affinity weight, not a share of followers" small>
          <RankedBars title="Brand affinity" points={audienceBrands} /></Panel>
      </div>
      <AudienceBrandLogos brands={audienceBrands} />
    </ReportSection>

    <ReportSection id={sectionId("audience")} title="Audience" caption="Who follows the account. Locations describe followers.">
      <div className={styles.audienceGrid}>
        <Panel title="Gender" small><DistributionDonut title="Gender" points={sharePoints(gender.length ? gender : groupPoints(joint,"gender"), { unit: audience.gender_distribution_unit, full: true })} /></Panel>
        <article className={styles.panel}><AudienceTabs name="Location view" title={<>Location <ReportTooltip title="Audience location" label="About audience location">Share of followers in each place, from location tags, language and recent activity.</ReportTooltip></>} items={[
          { label: "Countries", chart: <RankedBars title="Countries" printLimit={6} points={sharePoints(countryPoints, { unit: countryUnit })} /> },
          { label: "Cities", chart: <RankedBars title="Cities" printLimit={6} points={sharePoints(toPoints(audience.cities), { unit: audience.cities_unit, fallback: countryUnit })} /> },
        ]} /></article>
        <article className={styles.panel}><AudienceTabs name="Demographic view" title="Demographics" items={[
          { label: "Age", chart: <Columns title="Audience age" points={sharePoints(toPoints(audience.age_distribution).length ? toPoints(audience.age_distribution) : groupPoints(joint,"age_range"), { unit: audience.age_distribution_unit ?? audience.gender_age_distribution_unit, full: true })} /> },
          { label: "Language", chart: <Columns title="Audience languages" points={sharePoints(toPoints(audience.languages), { unit: audience.languages_unit, full: true, fallback: countryUnit })} /> },
          { label: "Ethnicity", chart: <Columns title="Audience ethnicity" points={sharePoints(toPoints(audience.ethnicities), { unit: audience.ethnicities_unit, full: true, fallback: countryUnit })} /> },
        ]} /><p className={styles.caption}>Inferred by the provider from public profile signals.</p></article>
      </div>
      <Panel title="Who the followers are" description="Reported separately from the provider’s credibility score" small><FollowerTypes points={followerTypes} /></Panel>
    </ReportSection>

    <ReportSection id={sectionId("conversation")} title="Conversation and lookalikes" caption="What the creator talks about and the accounts linked by the provider.">
      <div className={styles.columnsTwo + " " + styles.alignStart}>
        <TopicChips title="Most-used hashtags" description="From the creator’s own captions" values={fields.topics.top_hashtags} prefix="#" />
        <TopicChips title="Most-tagged accounts" description="Mentions in the creator’s posts" values={fields.topics.top_mentions} prefix="@" />
      </div>
      <RelatedProfiles title="Creators with a similar audience" description="Audience lookalikes" data={audience.lookalikes} platform={platform} links={relatedLinks} />
      {Array.isArray(fields.relatedProfiles.lookalikes) && fields.relatedProfiles.lookalikes.length > 0 &&
        <RelatedProfiles title="Similar creators" description="Creator lookalikes" data={fields.relatedProfiles.lookalikes} platform={platform} links={relatedLinks} />}
    </ReportSection>

    <footer className={styles.footer}>Data from Phyllo{username && " for @" + username} on {platformLabel}{date && ", saved " + date}.
      {apifyUpdatedAt && " Available metrics and content refreshed from Apify on " + displayDate(apifyUpdatedAt) + "."} Viewing, sharing or exporting this report uses no credits.</footer>
    <ProviderAppendix fields={{ ...fields, estimates: { ...fields.estimates, creator_gmv: gmv } }} />
    {allowContact && <details className={styles.details}><summary>Contact and unmapped provider data</summary>
      <DataValue value={{ contacts: fields.contacts, extensions }} allowPrivate />
    </details>}
  </div>;
}
