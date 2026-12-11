"use client";

import { useActionState, useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CONTROL_CENTER, CONTROL_TABS, controlCenterHref, resolveControlTab, type ControlTab } from "@/lib/discovery/control-center/navigation";
import type { DiscoveryControlSettings } from "@/lib/discovery/control-center/discovery-control-types";
import { updateDiscoveryControlSettingsAction, type DiscoverySettingsActionState } from "../actions";
import { Card, Status } from "./control-center-ui";

const INITIAL: DiscoverySettingsActionState = { ok: false };
type RadioOption = { value: string; label: string; description: string };

const sources: RadioOption[] = [
  { value: "platform_database_only", label: "Platform database only", description: "Search existing operational creators and imported profiles. Skip live acquisition." },
  { value: "hybrid", label: "Hybrid (database-first)", description: "Start with the database. Queue an Apify backfill when creator coverage is insufficient." },
  { value: "apify_live_only", label: "Apify live only", description: "Prioritize live discovery according to the selected search priority." },
];
const priorities: RadioOption[] = [
  { value: "database_first", label: "Database first", description: "Evaluate existing creator coverage before trying a live backfill." },
  { value: "apify_first", label: "Apify first", description: "Start the live lookup before or alongside the database merge in Apify live-only mode." },
];
const enrichment: RadioOption[] = [
  { value: "never", label: "Never", description: "Allow manual refresh through the existing workflow." },
  { value: "shortlisted", label: "When shortlisted", description: "Queue enrichment when a creator is added to a Discovery shortlist." },
  { value: "before_proposal", label: "Before proposal", description: "Also enrich creators before sending a client proposal." },
  { value: "always", label: "Always", description: "Permit automated triggers across detail, freshness, campaign and shortlist workflows." },
];

function RadioGroup({ name, value, options, onChange }: { name: string; value: string; options: RadioOption[]; onChange?: (value: string) => void }) {
  return <div className="dcc-radios">{options.map(option =>
    <label className="dcc-radio" key={option.value}>
      <input type="radio" name={name} value={option.value} defaultChecked={value === option.value}
        onChange={onChange ? () => onChange(option.value) : undefined} />
      <span><strong>{option.label}</strong><small>{option.description}</small></span>
    </label>
  )}</div>;
}

function SettingsForm({ settings, tab, apify, dna, state, formAction, pending }: {
  settings: DiscoveryControlSettings; tab: ControlTab; apify?: ReactNode; dna?: ReactNode;
  state: DiscoverySettingsActionState; formAction: (data: FormData) => void; pending: boolean;
}) {
  const [source, setSource] = useState<string>(settings.discoverySource);
  const [threshold, setThreshold] = useState(settings.coverageThreshold);
  return <form action={formAction} hidden={tab === "overview" || tab === "phyllo"} className="dcc-settings"
    onInvalid={event => {
      const panel = (event.target as HTMLElement).closest<HTMLElement>("[data-control-tab]");
      if (panel && panel.hidden) window.history.pushState(null, "", controlCenterHref(panel.dataset.controlTab as ControlTab));
    }}>
    <section data-control-tab="apify" hidden={tab !== "apify"} className="dcc-stack" aria-labelledby="tab-apify">
      <div id="apify-settings" tabIndex={-1} className="dcc-stack">{apify}</div>
      <div className="dcc-providers">
        <Card title="Cost protection" id="apify-cost-protection">
          <p className="dcc-muted">Discovery acquisition requires both daily limits to be greater than zero.</p>
          <div className="dcc-numeric-fields">
            <div><Label htmlFor="maxRequestsPerDay">Max requests per day</Label>
              <Input id="maxRequestsPerDay" name="maxRequestsPerDay" type="number" min={0} defaultValue={settings.costProtection.maxRequestsPerDay} /></div>
            <div><Label htmlFor="maxCreditsPerDay">Max credits per day</Label>
              <Input id="maxCreditsPerDay" name="maxCreditsPerDay" type="number" min={0} step={0.01} defaultValue={settings.costProtection.maxCreditsPerDay} /></div>
          </div>
          <label className="dcc-check"><input type="checkbox" name="confirmBeforeExceed" defaultChecked={settings.costProtection.confirmBeforeExceed} /><span>Require admin confirmation before exceeding limits <small>Reserved for a future approval flow</small></span></label>
        </Card>
        <Card title="Automatic enrichment" id="apify-enrichment">
          <p className="dcc-muted">Choose when Discovery may enrich standard creator data automatically.</p>
          <RadioGroup name="automaticEnrichment" value={settings.automaticEnrichment} options={enrichment} />
        </Card>
      </div>
    </section>
    <section data-control-tab="dna" hidden={tab !== "dna"} className="dcc-stack" aria-labelledby="tab-dna">
      <div id="creator-dna-settings" className="dcc-stack" tabIndex={-1}>{dna}</div>
      <div className="dcc-providers">
        <Card title="DNA policy">
          <p className="dcc-muted">Control what Discovery generates, updates and scores.</p>
          <label className="dcc-check"><input type="checkbox" name="dnaGenerateAfterImport" defaultChecked={settings.dnaPolicy.generateAfterImport} /> Generate DNA after Apify import</label>
          <label className="dcc-check"><input type="checkbox" name="dnaUpdateAfterEnrichment" defaultChecked={settings.dnaPolicy.updateAfterEnrichment} /> Update DNA after enrichment runs</label>
          <label className="dcc-check"><input type="checkbox" name="dnaCalculateCompleteness" defaultChecked={settings.dnaPolicy.calculateCompleteness} /> Calculate DNA completeness scores</label>
        </Card>
        <Card title="Data freshness">
          <p className="dcc-muted">Flag older enrichment data in browse results.</p>
          <div className="dcc-field"><Label htmlFor="dataFreshnessDays">Mark data outdated after</Label>
            <select id="dataFreshnessDays" name="dataFreshnessDays" defaultValue={settings.dataFreshnessDays ?? ""}>
              <option value="">Ignore freshness</option><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option>
            </select>
          </div>
          <p className="dcc-muted">Freshness labels do not trigger an Apify refresh.</p>
        </Card>
      </div>
    </section>
    <section data-control-tab="policies" hidden={tab !== "policies"} className="dcc-stack" aria-labelledby="tab-policies">
      <div className="dcc-providers" id="discovery-policies" tabIndex={-1}>
        <Card title="Discovery source">
          <p className="dcc-muted">Choose where creator candidates come from.</p>
          <RadioGroup name="discoverySource" value={settings.discoverySource} options={sources} onChange={setSource} />
        </Card>
        <Card title="Search priority">
          <p className="dcc-muted">Set the order used by hybrid and live discovery.</p>
          <RadioGroup name="searchPriority" value={settings.searchPriority} options={priorities} />
        </Card>
      </div>
      <Card title="Coverage threshold">
        <p className="dcc-muted">Minimum database coverage before hybrid mode skips Apify backfill.</p>
        <div className="dcc-field">
          <div className="dcc-provider-head"><Label htmlFor="coverageThreshold">Minimum coverage</Label><Status>{amountThreshold(threshold, source)}</Status></div>
          <input name="coverageThreshold" type="hidden" value={threshold} />
          <input id="coverageThreshold" type="range" min={0} max={100} step={5} value={threshold}
            onChange={event => setThreshold(event.currentTarget.valueAsNumber)} disabled={source !== "hybrid"} />
        </div>
      </Card>
    </section>
    <div className="dcc-save">
      <div className="dcc-save-text">
        {state.message ? <span role="status" data-error={!state.ok}>{state.ok && <Check aria-hidden size={16} />}{state.message}</span>
          : <span className="dcc-muted">Save changes across Apify, Creator DNA, and Settings &amp; Policies.</span>}
      </div>
      <Button type="submit" disabled={pending} className="dcc-primary"><Save aria-hidden size={16} />{pending ? "Saving…" : "Save discovery settings"}</Button>
    </div>
  </form>;
}

function amountThreshold(threshold: number, source: string) {
  return source === "hybrid" ? threshold + "%" : threshold + "% · Hybrid mode only";
}

function revealAnchor() {
  const id = window.location.hash.slice(1);
  const target = id && document.getElementById(id);
  if (target && target.closest(".dcc") && !target.closest("[hidden]")) {
    target.scrollIntoView({ block: "nearest" });
    if (target.tabIndex < 0 && target.hasAttribute("tabindex")) target.focus({ preventScroll: true });
  }
}

export function DiscoveryEngineSettingsSection({ settings, overview, phyllo, apify, dna }: {
  settings?: DiscoveryControlSettings;
  overview: ReactNode;
  phyllo?: ReactNode;
  apify?: ReactNode;
  dna?: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(updateDiscoveryControlSettingsAction, INITIAL);
  const params = useSearchParams();
  const requested = params.get("tab");
  const visible = CONTROL_TABS.filter(({ id }) => id === "overview" || (id === "phyllo" ? Boolean(phyllo) : Boolean(settings)));
  const ids = visible.map(item => item.id);
  const tab = resolveControlTab(requested, ids);

  useEffect(() => {
    if (!requested && window.location.hash) {
      const accessible = CONTROL_TABS.filter(({ id }) => id === "overview" || (id === "phyllo" ? Boolean(phyllo) : Boolean(settings)));
      const legacy = resolveControlTab(null, accessible.map(item => item.id), window.location.hash.slice(1));
      if (legacy !== "overview") {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", legacy);
        window.history.replaceState(null, "", url);
        return;
      }
    }
    revealAnchor();
  }, [requested, phyllo, settings]);

  function activate(event: MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
    if (!link || link.origin !== location.origin || link.pathname !== CONTROL_CENTER) return;
    const next = new URL(link.href);
    event.preventDefault();
    window.history.pushState(null, "", next);
    if (resolveControlTab(next.searchParams.get("tab"), ids) === tab) revealAnchor();
  }

  return <div onClick={activate}>
    <nav className="dcc-tabs" aria-label="Control Center sections">
      {visible.map(item => <a key={item.id} id={"tab-" + item.id} href={controlCenterHref(item.id)}
        aria-current={item.id === tab ? "page" : undefined}>{item.label}</a>)}
    </nav>
    <section hidden={tab !== "overview"} className="dcc-stack" aria-labelledby="tab-overview">{overview}</section>
    {phyllo && <section hidden={tab !== "phyllo"} className="dcc-stack" aria-labelledby="tab-phyllo">{phyllo}</section>}
    {settings && <SettingsForm key={JSON.stringify(settings)} settings={settings} tab={tab} apify={apify} dna={dna} state={state} formAction={formAction} pending={pending} />}
  </div>;
}
