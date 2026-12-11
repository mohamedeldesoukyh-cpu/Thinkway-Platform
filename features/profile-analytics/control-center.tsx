import { ArrowUpRight, CalendarDays, ChevronDown, History, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { controlCenterHref } from "@/lib/discovery/control-center/navigation";
import { amount, Card, Meter, Metric, Notice, Status, timestamp } from "@/features/discovery/control-center/components/control-center-ui";
import type { PhylloControlCenterData } from "./control-center-data";
import { PHYLLO_MAX_ALLOCATION } from "./control-center-metrics";
import { updateProfileAnalyticsAllocation } from "./settings";

export function PhylloBillingNotice({ data }: { data: PhylloControlCenterData }) {
  if (data.health === "ready" && data.billingVerified && (data.credits?.percent ?? 0) < 75) return null;
  const title = data.health === "unconfigured" ? "Phyllo billing period is unconfigured"
    : data.health === "unavailable" ? "Phyllo usage is temporarily unavailable"
    : !data.billingVerified ? "Phyllo billing and retention verification is pending"
    : "Phyllo has reached " + amount(data.credits?.percent) + "% of its allocation";
  return <Notice title={title} action={<a className="dcc-button" href={controlCenterHref("phyllo", "phyllo-billing")}>Review billing setup <ArrowUpRight aria-hidden size={15} /></a>}>
    {data.health === "unconfigured" ? "Credit usage and remaining balance will appear once a billing period is configured." :
      data.health === "unavailable" ? "The Thinkway ledger could not provide a current balance." :
      !data.billingVerified ? "Review the subscription terms and retention requirements before activation." :
      "Check the remaining capacity before scheduling additional analyses."}
  </Notice>;
}

function requestStatus(status: string) {
  const labels: Record<string, string> = {
    reserved: "Reserved", dispatching: "Dispatching", uncertain: "Held for reconciliation",
    received: "Processing", failed: "Failed", invalid: "Invalid report", published: "Published",
  };
  return labels[status] ?? status;
}

export function ProfileAnalyticsControlCenter({ data }: { data: PhylloControlCenterData }) {
  const { credits, period, recent, periodHistory } = data;
  return <>
    <PhylloBillingNotice data={data} />
    <div className="dcc-phyllo-grid" id="phyllo-settings" tabIndex={-1}>
      <Card className="dcc-credit" id="phyllo-credits">
        <div className="dcc-credit-head">
          <p className="dcc-credit-label">Phyllo Analytics</p>
          <h2>Monthly credit consumption</h2>
          <div className="dcc-credit-reading">
            <strong>{credits && period ? amount(credits.used) + " / " + amount(period.allocation) : "Usage unavailable"}</strong>
            <span>{period ? "Monthly allocation " + amount(period.allocation) : "Allocation unconfigured"}</span>
          </div>
          <Meter value={credits?.percent ?? null} label="Phyllo monthly credit usage" />
          <div className="dcc-meter-label"><span>{credits ? amount(credits.percent) + "% utilized" : "Utilization unavailable"}</span><span>Hard cap {PHYLLO_MAX_ALLOCATION} credits</span></div>
        </div>
        <div className="dcc-metrics dcc-credit-breakdown">
          <Metric label="Consumed in ledger" value={amount(credits?.consumed)} />
          <Metric label="Reserved or held" value={amount(credits?.held)} />
          <Metric label="Available in Thinkway" value={amount(credits?.remaining)} />
        </div>
        <dl className="dcc-date-list">
          <div><dt>Billing period starts</dt><dd>{period ? timestamp(period.starts_at) : "Not configured"}</dd></div>
          <div><dt>Billing period ends</dt><dd>{period ? timestamp(period.ends_at) : "Not configured"}</dd></div>
          <div><dt>Next reset</dt><dd>{period ? timestamp(period.ends_at) : "Pending verification"}</dd></div>
        </dl>
        {period && <p className="dcc-credit-note">Thinkway ledger, including {amount(period.external_consumed)} reconciled externally. Provider balance may differ.</p>}
      </Card>
      <div className="dcc-stack">
        <Card title="Provider status" id="phyllo-provider">
          <dl className="dcc-status-list">
            <div><dt>Credentials</dt><dd><Status tone={data.credentialsConfigured ? "good" : "warning"}>{data.credentialsConfigured ? "Configured" : "Missing"}</Status></dd></div>
            <div><dt>Generation</dt><dd><Status tone={data.generationEnabled ? "good" : "warning"}>{data.generationEnabled ? "Enabled" : data.generationConfigured && data.health === "unavailable" && !period ? "Status unavailable" : "Disabled"}</Status></dd></div>
            <div><dt>Worker configuration</dt><dd><Status>{data.workerEnabled == null ? "Not reported by app" : data.workerEnabled ? "Enabled" : "Disabled"}</Status></dd></div>
            <div><dt>Billing verification</dt><dd><Status tone={data.billingVerified ? "good" : "neutral"}>{data.billingVerified ? "Confirmed" : "Pending"}</Status></dd></div>
          </dl>
        </Card>
        <Card title="Subscription">
          <div className="dcc-price">
            <div><strong>$250/mo</strong><span>Dec 2026–Feb 2027</span></div>
            <div><strong>$350/mo</strong><span>From Mar 2027</span></div>
          </div>
          <p className="dcc-muted">Quarterly invoicing · Up to {PHYLLO_MAX_ALLOCATION} analyses per month</p>
        </Card>
      </div>
    </div>
    <Card className="dcc-billing-card" id="phyllo-billing">
      <div className="dcc-panel-heading">
        <span className="dcc-action-icon"><CalendarDays aria-hidden size={19} /></span>
        <div><h2>Billing &amp; allocation</h2><p className="dcc-muted">{period ? "Manage the cap for the active billing period." : "Configure the billing period before setting the monthly cap."}</p></div>
        <Status tone={period ? "good" : "neutral"}>{period ? "Active period" : "Period unavailable"}</Status>
      </div>
      {period ? <div className="dcc-billing">
        <p className="dcc-muted">{timestamp(period.starts_at)} <span aria-hidden="true">→</span> {timestamp(period.ends_at)}</p>
        <form action={updateProfileAnalyticsAllocation} className="dcc-billing-form">
          <input type="hidden" name="period" value={period.id} />
          <div><Label htmlFor="phyllo-allocation">Monthly cap</Label>
            <Input key={period.allocation} id="phyllo-allocation" name="allocation" type="number" min={1} max={PHYLLO_MAX_ALLOCATION} required defaultValue={period.allocation} />
          </div>
          <Button type="submit" className="dcc-primary"><Save aria-hidden size={16} /> Save cap</Button>
        </form>
      </div> : <p className="dcc-muted">{data.health === "unconfigured"
        ? "Have a billing operator configure the verified reset dates and external usage. The cap becomes editable for the active period."
        : "Billing information could not be loaded. Reload to check the current period before changing the allocation."}</p>}
    </Card>
    <Card title="Recent analytics requests">
      {recent == null ? <p className="dcc-muted">{data.health === "unconfigured" ? "No verified period is available to report request activity." : "Request activity is unavailable."}</p>
        : recent.length === 0 ? <p className="dcc-muted">No requests in the current billing period.</p>
        : <div className="dcc-table-scroll"><table>
          <thead><tr><th scope="col">Platform</th><th scope="col">Status</th><th scope="col">Requested</th><th scope="col">Account ID</th><th scope="col">Analyst ID</th></tr></thead>
          <tbody>{recent.map(request => <tr key={request.id}>
            <td className="dcc-capitalize">{request.platform}</td><td>{requestStatus(request.state)}</td><td>{timestamp(request.created_at)}</td>
            <td>{request.account_id ?? "Removed"}</td><td>{request.actor_id}</td>
          </tr>)}</tbody>
        </table></div>}
    </Card>
    <Card className="dcc-history-card">
      <details className="dcc-history"><summary>
        <span className="dcc-action-icon"><History aria-hidden size={18} /></span>
        <span className="dcc-history-title"><strong>Billing period history</strong><small>{periodHistory.length ? periodHistory.length + " past " + (periodHistory.length === 1 ? "period" : "periods") : "No past periods"}</small></span>
        <ChevronDown className="dcc-chevron" aria-hidden size={18} />
      </summary>
        {periodHistory.length ? <div className="dcc-table-scroll"><table>
          <thead><tr><th scope="col">Period start</th><th scope="col">Period end</th><th scope="col">Allocation</th><th scope="col">Ledger units used</th></tr></thead>
          <tbody>{periodHistory.map(record => <tr key={record.id}><td>{timestamp(record.starts_at)}</td><td>{timestamp(record.ends_at)}</td><td>{amount(record.allocation)}</td><td>{amount(record.used)}</td></tr>)}</tbody>
        </table></div> : <p className="dcc-muted">No previous billing periods are available.</p>}
      </details>
    </Card>
  </>;
}
