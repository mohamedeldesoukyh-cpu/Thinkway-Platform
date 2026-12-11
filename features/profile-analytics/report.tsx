import { AudienceTabs } from "./audience-tabs";
import { object, type AnalyticsDocument } from "@/lib/profile-analytics/normalize";
import styles from "./report.module.css";

const labels: Record<string, string> = {
  follower_count:"Followers", subscriber_count:"Subscribers", average_likes:"Likes per post",
  average_comments:"Comments per post", average_views:"Views per post", average_reels_views:"Reel views",
  engagement_rate:"Provider engagement rate", sponsored_posts_performance:"Sponsored vs. organic",
  gender_age_distribution:"Age and gender", audience_likers:"Likers", audience_commenters:"Commenters",
  follower_types:"Follower types", brand_affinity:"Brand affinity", reputation_history:"Growth history",
};
export const analyticsLabel = (key: string) => labels[key] ?? key.replaceAll("_", " ").replace(/^\w/, first => first.toUpperCase());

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
  if (typeof value === "number") return new Intl.NumberFormat(undefined, {maximumFractionDigits:6}).format(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string") {
    const url = safeLink(value);
    return url ? <a href={url} target="_blank" rel="noreferrer">Open link</a> : value;
  }
  if (Array.isArray(value)) return value.length ? <ol className={styles.rows}>{value.map((item, index) => <li key={index}><DataValue value={item} /></li>)}</ol>
    : <span className={styles.muted}>No entries</span>;
  return <DataFields data={object(value)} />;
}

function DataFields({ data }: { data: Record<string, unknown> }) {
  return <dl className={styles.fields}>{Object.entries(data).map(([key,value]) => <div key={key}>
    <dt>{analyticsLabel(key)}</dt><dd><DataValue value={value} /></dd>
  </div>)}</dl>;
}

function Bars({ title, rows, labelFor, valueKey }: {
  title: string; rows: unknown; labelFor: (row: Record<string,unknown>) => string; valueKey: string;
}) {
  if (!Array.isArray(rows)) return null;
  const entries = rows.map(object).flatMap(row => {
    const value = row[valueKey];
    const label = labelFor(row);
    return typeof value === "number" && Number.isFinite(value) && value >= 0 && label ? [{ label, value }] : [];
  });
  if (!entries.length) return null;
  const maximum = entries.reduce((max, item) => Math.max(max, item.value), 0);
  return <figure className={styles.card}>
    <figcaption>{title}</figcaption>
    <ol className={styles.bars}>{entries.map(({label,value}, index) => <li key={label + index}>
      <span>{label}</span><meter min={0} max={maximum || 1} value={value} aria-label={label} />
      <span><DataValue value={value} /></span>
    </li>)}</ol>
  </figure>;
}

function PriceRanges({ value }: { value: unknown }) {
  const pricing = object(value);
  if (typeof pricing.currency !== "string" || !/^[A-Z]{3}$/i.test(pricing.currency)) return null;
  const currency = new Intl.NumberFormat(undefined, { style: "currency", currency: pricing.currency, maximumFractionDigits: 2 });
  const ranges = Object.entries(object(pricing.post_type)).flatMap(([kind, value]) => {
    const {min,max} = object(value);
    return typeof min === "number" && typeof max === "number" && Number.isFinite(min) && Number.isFinite(max)
      && min >= 0 && max >= min ? [{kind,min,max}] : [];
  });
  if (!ranges.length) return null;
  const limit = ranges.reduce((max, range) => Math.max(max, range.max), 1);
  return <figure className={styles.card}>
    <figcaption>Estimated range by format</figcaption>
    <ol className={styles.priceRanges}>{ranges.map(({kind,min,max}) => <li key={kind}>
      <span>{analyticsLabel(kind)}</span>
      <div className={styles.priceTrack} aria-hidden="true"><i style={{left: min * 100 / limit + "%", width: (max - min) * 100 / limit + "%"}} /></div>
      <span>{currency.format(min)} – {currency.format(max)}</span>
    </li>)}</ol>
  </figure>;
}

function ContentGroup({ name, rows }: { name: string; rows: unknown }) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return <div><h3>{analyticsLabel(name)}</h3><div className={styles.contentRail}>
    {rows.map((value, index) => {
      const item = object(value);
      const image = safeLink(item.thumbnail_url);
      return <article className={styles.card} key={index}>
        {image && <img className={styles.thumbnail} src={image} loading="lazy" referrerPolicy="no-referrer" alt="" />}
        <DataValue value={value} />
      </article>;
    })}
  </div></div>;
}

const sections = [
  ["performance", "Performance"],
  ["estimates", "Pricing and commerce"],
  ["growth", "Growth and interests"],
  ["audience", "Audience"],
] as const;

export function AnalyticsReport({ document, accountLabel, allowContact }: {
  document: AnalyticsDocument; accountLabel: string; allowContact: boolean;
}) {
  const { metadata, fields, extensions } = document;
  const identity = fields.identity;
  const followers = object(fields.audiences.audience ?? fields.audiences.root_audience);
  const likers = object(fields.audiences.audience_likers);
  const history = fields.growth.reputation_history;
  const avatar = safeLink(identity.image_url);
  const kpis = ["follower_count","subscriber_count","engagement_rate","sponsored_posts_performance","average_likes","average_comments","average_views","average_reels_views"];
  const audienceDimensions = ["countries","cities","gender_age_distribution","languages","ethnicities","interests","brand_affinity","follower_types"];
  const chartLabel = (row: Record<string,unknown>) => [row.name ?? row.code ?? row.gender, row.age_range].filter(item => typeof item === "string").join(" · ");
  return <div className={styles.report}>
    <header className={styles.hero}>
      {avatar && <img className={styles.avatar} src={avatar} alt="" referrerPolicy="no-referrer" />}
      <div><p className={styles.muted}>Creator intelligence · Phyllo</p>
        <h1>{String(identity.full_name ?? accountLabel)}</h1>
        <p>@{String(identity.platform_username)}{identity.is_verified === true ? " · Verified" : ""}</p>
        {metadata.generatedAt && <time dateTime={metadata.generatedAt}>Report generated {metadata.generatedAt.slice(0,10)}</time>}
      </div>
    </header>
    <nav className={styles.navigation} aria-label="Analytics sections">
      {sections.map(([id,title]) => <a key={id} href={"#" + id}>{title}</a>)}<a href="#history">History</a>
    </nav>
    <section id="performance"><h2>Performance</h2>
      <div className={styles.kpis}>{kpis.map(key => <div key={key} className={styles.card}>
        <span>{analyticsLabel(key)}</span><strong><DataValue value={fields.performance[key]} /></strong>
      </div>)}</div>
      <p className={styles.muted}>Performance measures use the provider’s calculation and reporting period.</p>
      {Object.entries(fields.content).map(([name, rows]) => <ContentGroup key={name} name={name} rows={rows} />)}
      <details><summary>Performance breakdown</summary><DataFields data={fields.performance} /></details>
    </section>
    <section id="estimates"><h2>Pricing and commerce</h2>
      {Object.keys(fields.estimates).length ? <><p className={styles.muted}>Provider estimates for reference.</p><PriceRanges value={fields.estimates.pricing} /><details><summary>Pricing model and estimates</summary><DataFields data={fields.estimates} /></details></>
        : <p className={styles.muted}>No pricing or commerce estimates were supplied.</p>}
      {Object.keys(fields.livestream).length > 0 && <details><summary>Livestream intelligence</summary><DataFields data={fields.livestream} /></details>}
    </section>
    <section id="growth"><h2>Growth and interests</h2>
      <div className={styles.charts}>
        {["follower_count","subscriber_count","following_count","average_likes"].map(key =>
          <Bars key={key} title={analyticsLabel(key) + " by month"} rows={history} labelFor={row => String(row.month ?? "")} valueKey={key} />)}
      </div>
      <DataFields data={fields.topics} />
      {Object.keys(fields.growth).length > 0 && <details><summary>Monthly observations</summary><DataFields data={fields.growth} /></details>}
    </section>
    <section id="audience"><h2>Audience</h2>
      {[["Followers", followers], ["Likers", likers]] .map(([population, data]) => {
        const distribution = object(data);
        if (!Object.keys(distribution).length) return null;
        return <div key={String(population)}><h3>{String(population)}</h3>
          <AudienceTabs items={audienceDimensions.filter(key => Array.isArray(distribution[key]) && distribution[key].length).map(key => ({
            label: analyticsLabel(key),
            chart: <Bars title={analyticsLabel(key)} rows={distribution[key]} labelFor={chartLabel} valueKey="value" />,
          }))} />
        </div>;
      })}
      <details><summary>Audience data and related profiles</summary><DataFields data={fields.audiences} /><DataFields data={fields.relatedProfiles} /></details>
    </section>
    <section><h2>Profile details</h2><DataFields data={identity} /><DataFields data={fields.classification} />
      {allowContact && <DataFields data={fields.contacts} />}
      {allowContact && Object.values(extensions).some(group => Object.keys(group).length) &&
        <details><summary>Additional provider fields</summary><DataFields data={extensions} /></details>}
    </section>
  </div>;
}
