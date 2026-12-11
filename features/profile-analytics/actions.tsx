"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

type Summary = {
  canGenerate: boolean;
  view: string;
  report: string | null;
  history: string | null;
  analyzedAt: string | null;
  summary: Record<string, unknown> | null;
  job: { id: string; state: string } | null;
};

const progressing = new Set(["reserved", "dispatching", "received"]);
const statusLabels: Record<string, string> = {
  reserved: "Analysis queued", dispatching: "Analysis in progress", received: "Saving analytics",
  published: "Analytics saved", uncertain: "Awaiting credit reconciliation", failed: "Analysis failed", invalid: "The provider report could not be verified",
  cancelled: "Analysis cancelled",
};

export function ProfileAnalyticsActions({ accountId, reprocessRequestId, toolbarButtonClassName, reprocessOnly = false }: { accountId: string; reprocessRequestId?: string; toolbarButtonClassName?: string; reprocessOnly?: boolean }) {
  const router = useRouter();
  const [data, setData] = useState<Summary>();
  const [confirmation, setConfirmation] = useState<{token: string; identifier: string; platform: string}>();
  const [jobId, setJobId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const endpoint = "/api/profile-analytics/" + accountId;

  useEffect(() => {
    if (reprocessOnly || !/^[0-9a-f-]{36}$/i.test(accountId)) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const response = await fetch(endpoint + (jobId ? "?request=" + jobId : ""), { signal: controller.signal });
        if (!response.ok) { if (jobId && response.status >= 500) timer = setTimeout(read, 5000); return; }
        const next: Summary = await response.json();
        setData(next);
        if (jobId && next.job?.state === "published" && next.report) router.push(next.report);
        else if (next.job && progressing.has(next.job.state)) timer = setTimeout(read, 2500);
      } catch {
        if (!controller.signal.aborted && jobId) timer = setTimeout(read, 5000);
      }
    }
    void read();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [accountId, endpoint, jobId, router, reprocessOnly]);

  async function submit(intent: "preview" | "confirm" | "reprocess") {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent, token: confirmation?.token, requestId: reprocessRequestId }),
      });
      const result = await response.json();
      if (!response.ok) { setError(result.error); return; }
      if (intent === "preview") setConfirmation(result);
      else if (intent === "reprocess") setNotice("Saved analytics reprocessed.");
      else { setConfirmation(undefined); setJobId(result.requestId); }
    } catch {
      setError("The connection was interrupted. Check the analysis status before trying again.");
    } finally {
      setBusy(false);
    }
  }

  if (reprocessOnly) return reprocessRequestId ? <div>
    <button type="button" disabled={busy} onClick={() => void submit("reprocess")} className="rounded-md border px-3 py-1.5">Reprocess saved analytics</button>
    {(notice || error) && <p role="status">{notice || error}</p>}
  </div> : null;
  if (!data || (toolbarButtonClassName && !data.canGenerate && !data.report && !data.job)) return null;
  const inProgress = Boolean(jobId && !data.job) || Boolean(data.job && progressing.has(data.job.state));
  const canRequest = data.canGenerate && !inProgress && data.job?.state !== "uncertain";
  const followers = data.summary?.followers ?? data.summary?.subscribers;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {!toolbarButtonClassName && <Link className="font-semibold underline" href={data.report ?? data.view}>View Profile Analytics</Link>}
      {!toolbarButtonClassName && data.history && <Link className="underline" href={data.history}>Analytics History</Link>}
      {canRequest && !confirmation && <button type="button" disabled={busy} onClick={() => void submit("preview")} className={toolbarButtonClassName ?? "rounded-md border px-3 py-1.5"}>
        {data.report ? (toolbarButtonClassName ? "Refresh premium analytics" : "Refresh Premium Analytics") : "Profile Analytics"}
      </button>}
      {confirmation && <div role="group" aria-label="Confirm premium analysis" className="basis-full rounded-md border p-3">
        <p>Analyze @{confirmation.identifier} on {confirmation.platform}? This reserves one analysis from the monthly Phyllo allowance.</p>
        <button type="button" disabled={busy} onClick={() => void submit("confirm")} className="me-3 font-semibold underline">Confirm analysis</button>
        <button type="button" disabled={busy} onClick={() => setConfirmation(undefined)}>Cancel</button>
      </div>}
      {!toolbarButtonClassName && data.analyzedAt && <span className="basis-full text-xs text-muted-foreground">Phyllo · {new Date(data.analyzedAt).toLocaleDateString()}
        {typeof followers === "number" && " · " + new Intl.NumberFormat().format(followers) + (data.summary?.followers == null ? " subscribers" : " followers")}
      </span>}
      {!toolbarButtonClassName && data.summary && <div className="basis-full space-y-1 text-xs text-muted-foreground">
        {typeof data.summary.displayName === "string" && <p>{data.summary.displayName}{data.summary.verified === true && " · Verified"}</p>}
        {typeof data.summary.bio === "string" && <p className="line-clamp-2">{data.summary.bio}</p>}
        {Array.isArray(data.summary.topAudience) && data.summary.topAudience.length > 0 &&
          <p>Top audience countries · {data.summary.topAudience.join(", ")}</p>}
        <p>{[["following", "following"], ["postsCount", "posts"]].map(([key,label]) => typeof data.summary?.[key] === "number"
          ? new Intl.NumberFormat().format(data.summary[key] as number) + " " + label : null).filter(Boolean).join(" · ")}</p>
      </div>}
      {reprocessRequestId && <button type="button" disabled={busy} className="rounded-md border px-3 py-1.5" onClick={() => void submit("reprocess")}>Reprocess saved analytics</button>}
      {notice && <span role="status">{notice}</span>}
      {(error || inProgress || (data.job && (data.job.state !== "published" || jobId) && statusLabels[data.job.state])) && <span className="basis-full" role="status">
        {error || (data.job && (data.job.state !== "published" || jobId) && statusLabels[data.job.state]) || "Analysis queued"}
      </span>}
    </div>
  );
}
