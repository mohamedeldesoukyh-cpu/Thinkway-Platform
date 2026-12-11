import { ArrowUpRight, ChevronRight } from "lucide-react";
import { controlCenterHref } from "@/lib/discovery/control-center/navigation";
import type { DiscoveryControlCenterData } from "../queries";
import type { PhylloControlCenterData } from "@/features/profile-analytics/control-center-data";
import { PhylloBillingNotice } from "@/features/profile-analytics/control-center";
import { PHYLLO_MAX_ALLOCATION } from "@/features/profile-analytics/control-center-metrics";
import { amount, Card, Meter, Metric, Notice, Status, timestamp } from "./control-center-ui";

const discoverySource = {
  platform_database_only: "Database only", hybrid: "Hybrid", apify_live_only: "Apify live only",
} as const;

function jobLabel(value: string | undefined) {
  return value ? value.replaceAll("_", " ") : "Discovery job";
}

function ApifyMeters({ data }: { data: DiscoveryControlCenterData }) {
  const { usage, settings } = data;
  const { maxRequestsPerDay, maxCreditsPerDay } = settings.costProtection;
  const entries = [
    { label: "Requests", value: usage?.requestCount, cap: maxRequestsPerDay },
    { label: "Credits", value: usage?.creditsUsed, cap: maxCreditsPerDay },
  ];
  return <div className="dcc-budget-grid">{entries.map(({ label, value, cap }) => <div key={label}>
    <div className="dcc-budget-reading"><span>{label} today</span><strong>{value == null ? "Unavailable" : amount(value)}{cap > 0 && <span> / {amount(cap)}</span>}</strong></div>
    <Meter value={value != null && cap > 0 ? value * 100 / cap : null} label={"Apify daily " + label.toLowerCase()} />
    <div className="dcc-meter-label"><span>{cap > 0 ? "Daily limit " + amount(cap) : "No positive limit configured"}</span></div>
  </div>)}</div>;
}

export function DiscoveryControlOverview({ discovery, phyllo }: { discovery: DiscoveryControlCenterData | null; phyllo: PhylloControlCenterData | null }) {
  const job = discovery?.jobs?.[0];
  const latestRequest = phyllo?.recent?.[0];
  const incompleteApify = discovery && (!discovery.tokenConfigured ||
    discovery.settings.costProtection.maxRequestsPerDay <= 0 || discovery.settings.costProtection.maxCreditsPerDay <= 0);
  return <>
    {phyllo && <PhylloBillingNotice data={phyllo} />}
    {incompleteApify && <Notice title="Apify configuration needs attention" action={<a className="dcc-button" href={controlCenterHref("apify", "apify-settings")}>Review Apify <ArrowUpRight aria-hidden size={15} /></a>}>
      Apify acquisition requires configured credentials and positive daily limits.
    </Notice>}
    <div className="dcc-providers">
      {phyllo && <Card>
        <div className="dcc-provider-head"><div><h2>Phyllo Analytics</h2><p className="dcc-muted">Premium creator intelligence</p></div>
          <Status tone={phyllo.generationEnabled ? "good" : "warning"}>{phyllo.generationEnabled ? "Generation enabled" : phyllo.generationConfigured && phyllo.health === "unavailable" && !phyllo.period ? "Generation status unavailable" : "Generation disabled"}</Status></div>
        <div className="dcc-provider-reading"><strong>{phyllo.credits && phyllo.period ? amount(phyllo.credits.used) + " / " + amount(phyllo.period.allocation) : "Usage unavailable"}</strong>
          {phyllo.credits && <span>used or held this period</span>}</div>
        <Meter value={phyllo.credits?.percent ?? null} label="Monthly Phyllo credits" />
        <div className="dcc-meter-label"><span>{phyllo.credits ? amount(phyllo.credits.percent) + "% utilized" : "Utilization unavailable"}</span><span>Hard cap {PHYLLO_MAX_ALLOCATION}</span></div>
        <div className="dcc-provider-footer"><Status tone={phyllo.credentialsConfigured ? "good" : "warning"}>{phyllo.credentialsConfigured ? "Credentials configured" : "Credentials missing"}</Status>
          <a href={controlCenterHref("phyllo", "phyllo-credits")}>View Phyllo details <ChevronRight aria-hidden size={16} /></a></div>
      </Card>}
      {discovery && <Card>
        <div className="dcc-provider-head"><div><h2>Apify</h2><p className="dcc-muted">Standard creator discovery and enrichment</p></div><Status>{discoverySource[discovery.settings.discoverySource]}</Status></div>
        <ApifyMeters data={discovery} />
        <div className="dcc-provider-footer"><Status tone={discovery.tokenConfigured ? "good" : "warning"}>{discovery.tokenConfigured ? "Credentials configured" : "Credentials missing"}</Status>
          <a href={controlCenterHref("apify", "apify-settings")}>View Apify details <ChevronRight aria-hidden size={16} /></a></div>
      </Card>}
    </div>
    <section aria-labelledby="dcc-operations">
      <h2 id="dcc-operations" className="dcc-section-title">Operations at a glance</h2>
      <div className="dcc-metrics dcc-summary-metrics">
        {phyllo && <Metric label="Phyllo subscription" value="$250 / month" detail="$350 / month from March 2027" />}
        {discovery && <>
          <Metric label="Creators with DNA" value={amount(discovery.dna.total)} detail="Active creator profiles" />
          <Metric label="Provider queue" value={amount(discovery.pendingJobs)} detail="Pending and running Discovery jobs" />
        </>}
      </div>
    </section>
    <div className="dcc-providers">
      <Card title="Recent provider activity">
        <ul className="dcc-activity">
          {phyllo && <li><b>Phyllo</b><span>{latestRequest ? jobLabel(latestRequest.state) + " · " + latestRequest.platform :
            phyllo.recent ? "No requests in the current period" : "Request activity unavailable"}</span>
            {latestRequest && <time dateTime={latestRequest.created_at}>{timestamp(latestRequest.created_at)}</time>}</li>}
          {discovery && <li><b>Discovery / Apify</b><span>{job ? jobLabel(job.job_type) + " · " + job.status :
            discovery.jobs ? "No jobs recorded" : "Job history unavailable"}</span>
            {job && <time dateTime={job.created_at}>{timestamp(job.created_at)}</time>}</li>}
        </ul>
      </Card>
      {discovery && <CreatorDnaHealth data={discovery} />}
    </div>
  </>;
}

export function CreatorDnaHealth({ data }: { data: DiscoveryControlCenterData }) {
  const { dna } = data;
  return <Card title="Creator DNA health">
    <div className="dcc-metrics dcc-dna-metrics">
      <Metric label="Average completeness" value={dna.completeness == null ? "—" : amount(dna.completeness) + "%"}
        detail={dna.sampleSize ? "Latest " + amount(dna.sampleSize) + " scored active profiles" : "No scores available"} />
      <Metric label="Active creators missing DNA" value={amount(dna.missing)} detail={amount(dna.active) + " active creators"} />
    </div>
  </Card>;
}

export function ApifyOperations({ data }: { data: DiscoveryControlCenterData }) {
  return <>
    <div className="dcc-providers">
      <Card title="Daily Apify usage">
        <p className="dcc-muted">{data.usage ? "Usage date " + data.usage.usageDate + " (UTC)" : "Today's usage is unavailable."}</p>
        <ApifyMeters data={data} />
      </Card>
      <Card title="Provider status">
        <dl className="dcc-status-list">
          <div><dt>Credentials</dt><dd><Status tone={data.tokenConfigured ? "good" : "warning"}>{data.tokenConfigured ? "Configured" : "Missing"}</Status></dd></div>
          <div><dt>Discovery source</dt><dd><Status>{discoverySource[data.settings.discoverySource]}</Status></dd></div>
          <div><dt>Coverage fallback</dt><dd><Status>{data.fallbackEnabled ? "Enabled" : "Disabled"}</Status></dd></div>
          <div><dt>Redis queue</dt><dd><Status>{data.queueConfigured ? "Configured" : "Not configured"}</Status></dd></div>
          <div><dt>Inline backfill</dt><dd><Status>{data.inlineBackfillEnabled ? "Enabled" : "Disabled"}</Status></dd></div>
        </dl>
      </Card>
    </div>
    <Card title="Recent Discovery jobs">
      {data.jobs?.length ? <ul className="dcc-activity">{data.jobs.map(job =>
        <li key={job.id}><b>{jobLabel(job.job_type)}</b><span>{job.status}</span><time dateTime={job.created_at}>{timestamp(job.created_at)}</time></li>
      )}</ul> : <p className="dcc-muted">{data.jobs ? "No discovery jobs recorded." : "Job history is unavailable."}</p>}
      <a className="dcc-link" href="/settings/discovery-diagnostics">Open Discovery Diagnostics <ArrowUpRight aria-hidden size={15} /></a>
    </Card>
  </>;
}
