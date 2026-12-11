import type { ReactNode } from "react";
import { CircleHelp, BadgeCheck, Image as ImageIcon } from "lucide-react";
import { object, type AnalyticsDocument } from "@/lib/profile-analytics/normalize";
import { AudienceTabs } from "./audience-tabs";
import { ContentRail, ExportReport, ReportNavigation } from "./report-controls";
import { Columns, DistributionDonut, formatMetric, groupPoints, HistoryLine, number, PriceChart, RankedBars, sharePoints, toPoints } from "./report-charts";
import styles from "./report.module.css";
import { formatPercent, fullDistributionUnit, readPercentUnit } from "./percent";

const sections = [
  ["performance", "Performance"],
  ["estimates", "Price and safety report"],
  ["growth", "Growth & interests"],
  ["audience", "Audience"],
] as const;
const labels: Record<string,string> = {
  top_contents: "Top content", recent_contents: "Recent content", sponsored_contents: "Sponsored content",
  language: "Language spoken", age_group: "Creator’s age", platform_account_type: "Account type",
};
const label = (key: string) => labels[key] ?? key.replaceAll("_"," ").replace(/^\w/, first => first.toUpperCase());

function safeLink(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function DataValue({ value }: { value: unknown }) {
  if (value == null) return <span className={styles.muted}>Unavailable</span>;
  if (typeof value === "number") return new Intl.NumberFormat("en", {maximumFractionDigits:6}).format(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string") {
    const url = safeLink(value);
    return url ? <a href={url} target="_blank" rel="noreferrer">Open link</a> : value;
  }
  if (Array.isArray(value)) return value.length ? <ul className={styles.rows}>{value.map((item,index) => <li key={index}><DataValue value={item} /></li>)}</ul>
    : <span className={styles.muted}>No entries</span>;
  return <DataFields data={object(value)} />;
}

function DataFields({ data }: { data: Record<string, unknown> }) {
  return <dl className={styles.fields}>{Object.entries(data).map(([key,value]) => <div key={key}>
    <dt>{label(key)}</dt><dd>{number(value) && /_percentage(?:_value)?$/.test(key) ? formatPercent(value) : <DataValue value={value} />}</dd>
  </div>)}</dl>;
}

function Panel({title, description, children}: {title:string; description?:string; children:ReactNode}) {
  return <article className={styles.panel}><h3>{title}</h3>{description && <p>{description}</p>}{children}</article>;
}
function Tip({children}:{children:string}) {
  return <span className={styles.tip} tabIndex={0}><CircleHelp aria-hidden="true" size={16} />
    <span role="tooltip">{children}</span><span className="sr-only">{children}</span></span>;
}

function ContentGroup({ name, rows }: { name: string; rows: unknown }) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return <ContentRail title={label(name)}>{rows.map((value,index) => {
    const item = object(value);
    const image = safeLink(item.thumbnail_url);
    const link = safeLink(item.url);
    const title = String(item.title ?? item.description ?? label(name));
    const engagement = object(item.engagement);
    const date = typeof item.published_at === "string" ? item.published_at.slice(0,10) : null;
    return <article className={styles.contentCard} key={index}>
      <div className={styles.thumbnail}>
        {image ? <img src={image} loading={index < 5 ? "eager" : "lazy"} referrerPolicy="no-referrer" alt="" /> : <ImageIcon aria-hidden="true" />}
      </div>
      <div className={styles.contentBody}>{date && <time dateTime={date}>{date}</time>}
        {link ? <a href={link} target="_blank" rel="noreferrer" title={title}>{title}</a> : <strong title={title}>{title}</strong>}
        <div className={styles.contentMetrics}>{Object.entries(engagement).flatMap(([key, value]) =>
          number(value) ? [<span key={key}>{formatMetric(value)} {key.trim().replace(/_count$/,"").replaceAll("_"," ")}{value === 1 ? "" : "s"}</span>] : [])}</div>
      </div>
    </article>;
  })}</ContentRail>;
}

function TopicChips({title,description,values,prefix}: {title:string; description:string; values:unknown; prefix:string}) {
  const names = Array.isArray(values) ? values.flatMap(item => {
    const name = typeof item === "string" ? item : object(item).name;
    return typeof name === "string" ? [prefix + name.replace(/^[#@]/,"")] : [];
  }) : [];
  return <Panel title={title} description={description}>
    {names.length ? <ul className={styles.chips}>{names.map((name,index) => <li key={name+index}>{name}</li>)}</ul>
      : <p className={styles.empty}>No entries available.</p>}
  </Panel>;
}

function RelatedProfiles({title, data}: {title:string; data:unknown}) {
  if (!Array.isArray(data) || !data.length) return null;
  return <ContentRail title={title}>{data.map((raw,index) => {
    const profile = object(raw);
    const name = profile.full_name ?? profile.platform_username;
    const href = safeLink(profile.url);
    const image = safeLink(profile.image_url);
    const size = profile.follower_count ?? profile.subscriber_count;
    if (typeof name !== "string") return null;
    const body = <><span className={styles.relatedAvatar}>{image ? <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" /> : name.slice(0,2)}</span><span>
      <strong>{name}</strong>{number(size) && <small>{formatMetric(size)} {profile.follower_count == null ? "subscribers" : "followers"}</small>}
    </span></>;
    return href ? <a key={index} className={styles.related} href={href} target="_blank" rel="noreferrer">{body}</a>
      : <div className={styles.related} key={index}>{body}</div>;
  })}</ContentRail>;
}

const kpis = [
  ["engagement_rate","Engagement rate"], ["sponsored_posts_performance","Sponsored posts performance"],
  ["average_likes","Average likes per post"], ["average_comments","Average comments per post"],
  ["average_views","Average views per video"], ["average_reels_views","Average views per reel"],
] as const;

export function AnalyticsReport({ document, accountLabel, allowContact, headerActions, reportHref }: {
  document: AnalyticsDocument; accountLabel: string; allowContact: boolean; headerActions?: ReactNode; reportHref: string;
}) {
  const {metadata, fields, extensions} = document;
  const identity = fields.identity;
  const classification = fields.classification;
  const performance = fields.performance;
  const audience = object(fields.audiences.audience ?? fields.audiences.root_audience);
  const avatar = safeLink(identity.image_url);
  const profileUrl = safeLink(identity.url);
  const name = String(identity.full_name ?? accountLabel);
  const username = String(identity.platform_username ?? "").replace(/^@/,"");
  const location = object(identity.location);
  const facts = {location: [location.city,location.country].filter(value => typeof value === "string").join(", "),
    age_group: classification.age_group, language: classification.language,
    gender: classification.gender, platform_account_type: classification.platform_account_type};
  const gender = toPoints(audience.gender_distribution ?? fields.audiences.gender_distribution);
  const joint = audience.gender_age_distribution;
  const countryPoints = toPoints(audience.countries);
  const countryUnit = readPercentUnit(audience.countries_unit) ?? fullDistributionUnit(countryPoints.map(point => point.value));
  const units = object(extensions.profile.metric_units);
  const interests = toPoints(audience.interests);
  const interestFallback = interests.some(point => point.value > 1) ? "percentage_points" : "fraction";
  const followerTypes = sharePoints(toPoints(audience.follower_types), {unit:audience.follower_types_unit,full:true});
  const realFollowers = followerTypes.find(point => point.label.toLowerCase() === "real");
  const descriptions = Object.values(object(fields.estimates.pricing_explanations)).flatMap(value => {
    const text = object(value).description;
    return typeof text === "string" ? [text] : [];
  });
  return <div className={styles.report} data-analytics-print>
    <header className={styles.hero}>
      <div className={styles.heroBar}><span>Profile Analytics</span>{metadata.generatedAt &&
        <time dateTime={metadata.generatedAt}>Report generated {metadata.generatedAt.slice(0,10)}</time>}</div>
      <div className={styles.identity}>
        <div className={styles.avatar}>{avatar ? <img src={avatar} alt="" referrerPolicy="no-referrer" /> : name.slice(0,2).toUpperCase()}</div>
        <div className={styles.identityText}><h1>{name}{identity.is_verified === true && <BadgeCheck aria-label="Verified account" />}</h1>
          {username && (profileUrl ? <a href={profileUrl} target="_blank" rel="noreferrer">@{username}</a> : <span>@{username}</span>)}
          {typeof (identity.introduction ?? identity.biography) === "string" && <p>{String(identity.introduction ?? identity.biography)}</p>}
        </div>
        <div className={styles.headerActions}>{headerActions}<ExportReport reportHref={reportHref} /></div>
      </div>
      <dl className={styles.facts}>{Object.entries(facts).filter(([,value]) => typeof value === "string" && value).map(([key,value]) =>
        <div key={key}><dt>{label(key)}</dt><dd>{String(value)}</dd></div>)}</dl>
    </header>

    <ReportNavigation sections={sections} name={name} reportHref={reportHref} />

    <section id="performance" className={styles.section}><h2>Performance</h2>
      <div className={styles.leadMetrics}>
        <div className={styles.metric}><span>{performance.follower_count == null && performance.subscriber_count != null ? "Subscribers" : "Followers"}</span>
          <strong>{formatMetric(performance.follower_count ?? performance.subscriber_count)}</strong>
          {realFollowers?.displayValue && <small className={styles.metricCaption}>{realFollowers.displayValue} real followers</small>}</div>
        {kpis.slice(0,2).map(([key,title]) => <div className={styles.metric} key={key}>
          <span>{title}<Tip>{key === "engagement_rate" ? "Reported by Phyllo using its engagement definition." : "Compares engagement on sponsored and organic posts."}</Tip></span>
          <strong>{number(performance[key]) ? formatPercent(performance[key], readPercentUnit(units[key] ?? extensions.profile[key + "_unit"])) : "—"}</strong>
        </div>)}
      </div>
      <div className={styles.secondaryMetrics}>{kpis.slice(2).map(([key,title]) => <div className={styles.metric} key={key}>
        <span>{title}</span><strong>{formatMetric(performance[key])}</strong>
      </div>)}</div>
      {["top_contents","recent_contents","sponsored_contents"].map(key => <ContentGroup key={key} name={key} rows={fields.content[key]} />)}
      <Panel title="Comments analysis"><p className={styles.empty}>Comment sentiment and purchase intent are unavailable in this saved report.</p></Panel>
      <details className={styles.details}><summary>Additional performance and content data</summary><DataFields data={performance} /><DataFields data={fields.content} /></details>
    </section>

    <section id="estimates" className={styles.section}><h2>Price and safety report</h2>
      <Panel title="Creator’s estimated price" description="Provider estimates can vary with format, audience, and engagement.">
        <div className={styles.columnsTwo}><div className={styles.explanations}><h4>What’s driving this price?</h4>
          {descriptions.length ? <ul>{descriptions.map((text,index) => <li key={index}>{text}</li>)}</ul>
            : <p className={styles.empty}>No pricing explanation was supplied.</p>}</div>
          <div>{fields.estimates.pricing == null ? <p className={styles.empty}>No pricing estimate available.</p> : <PriceChart pricing={fields.estimates.pricing} />}</div></div>
        {Object.keys(fields.estimates).length > 0 && <details className={styles.details}><summary>Pricing model and commerce data</summary><DataFields data={fields.estimates} /></details>}
      </Panel>
      <Panel title="Content safety"><p className={styles.empty}>A safety assessment is unavailable in this saved report.</p></Panel>
    </section>

    <section id="growth" className={styles.section}><h2>Growth &amp; interests</h2>
      <div className={styles.columnsTwo}>
        <HistoryLine label="Followers growth" history={fields.growth.reputation_history} metric={performance.follower_count == null && performance.subscriber_count != null ? "subscriber_count" : "follower_count"} />
        <HistoryLine label="Likes growth" history={fields.growth.reputation_history} metric="average_likes" />
      </div>
      <div className={styles.columnsTwo}>
        <TopicChips title="Frequently used hashtags" description="Hashtags found in the creator’s content." values={fields.topics.top_hashtags} prefix="#" />
        <TopicChips title="Frequently tagged accounts" description="Accounts mentioned in the creator’s content." values={fields.topics.top_mentions} prefix="@" />
      </div>
      <details className={styles.details}><summary>All growth and topic data</summary><DataFields data={fields.growth} /><DataFields data={fields.topics} /></details>
    </section>

    <section id="audience" className={styles.section}><h2>Audience</h2>
      <div className={styles.audienceGrid}>
        <Panel title="Gender distribution"><DistributionDonut title="Gender distribution" points={sharePoints(gender.length ? gender : groupPoints(joint,"gender"), {unit:audience.gender_distribution_unit,full:true})} /></Panel>
        <Panel title="Audience location"><AudienceTabs name="Audience location" items={[
          {label:"Countries",chart:<RankedBars title="Countries" points={sharePoints(countryPoints, {unit:countryUnit})} />},
          {label:"Cities",chart:<RankedBars title="Cities" points={sharePoints(toPoints(audience.cities), {unit:audience.cities_unit,fallback:countryUnit})} />},
        ]} /></Panel>
        <Panel title="Audience demographics"><AudienceTabs name="Audience demographics" items={[
          {label:"Age",chart:<Columns title="Audience age" points={sharePoints(groupPoints(joint,"age_range"), {unit:audience.gender_age_distribution_unit,full:true})} />},
          {label:"Language",chart:<Columns title="Audience languages" points={sharePoints(toPoints(audience.languages), {unit:audience.languages_unit,full:true,fallback:countryUnit})} />},
          {label:"Ethnicity",chart:<Columns title="Audience ethnicity" points={sharePoints(toPoints(audience.ethnicities), {unit:audience.ethnicities_unit,full:true,fallback:countryUnit})} />},
        ]} /></Panel>
      </div>
      <div className={styles.columnsTwo}>
        <Panel title="Audience brand affinity" description="Brands associated with the audience."><RankedBars title="Brand affinity" points={readPercentUnit(audience.brand_affinity_unit) ? sharePoints(toPoints(audience.brand_affinity), {unit:audience.brand_affinity_unit}) : toPoints(audience.brand_affinity)} /></Panel>
        <Panel title="Audience interests" description="Topics associated with the audience."><RankedBars title="Audience interests" points={sharePoints(interests, {unit:audience.interests_unit,fallback:interestFallback})} /></Panel>
      </div>
      <div className={styles.columnsTwo}>
        <Panel title="Follower types"><DistributionDonut title="Follower types" points={followerTypes} /></Panel>
        <Panel title="Audience credibility" description="Provider-reported audience quality score.">
          <strong className={styles.priceTotal}>{formatMetric(audience.credibility_score ?? fields.audiences.credibility_score)}</strong>
        </Panel>
      </div>
      <RelatedProfiles title="Creators with similar audience" data={audience.lookalikes} />
      <RelatedProfiles title="Similar creators" data={fields.relatedProfiles.lookalikes} />
      <details className={styles.details}><summary>All audience evidence</summary><DataFields data={fields.audiences} /><DataFields data={fields.relatedProfiles} /></details>
    </section>

    <details className={styles.details}><summary>Additional profile details</summary><DataFields data={identity} /><DataFields data={classification} />
      <DataFields data={fields.livestream} />{allowContact && <DataFields data={fields.contacts} />}
      {allowContact && Object.values(extensions).some(group => Object.keys(group).length) && <DataFields data={extensions} />}
    </details>
  </div>;
}
