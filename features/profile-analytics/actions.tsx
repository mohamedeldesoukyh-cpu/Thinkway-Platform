"use client";
import { invalidateCreatorCard, loadCreatorCardPart } from "@/features/discovery/lib/creator-card-cache";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createPortal } from "react-dom";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Summary = {
  canGenerate: boolean;
  view: string;
  report: string | null;
  history: string | null;
  analyzedAt: string | null;
  summary: Record<string, unknown> | null;
  job: { id: string; state: string; approvedPilot?: boolean } | null;
};

const progressing = new Set(["reserved", "dispatching", "received"]);
const statusLabels: Record<string, string> = {
  reserved: "Analysis queued", dispatching: "Analysis in progress", received: "Saving analytics",
  published: "Analytics saved", uncertain: "Awaiting credit reconciliation", failed: "Analysis failed", invalid: "The provider report could not be verified",
  cancelled: "Analysis cancelled",
};

export function ProfileAnalyticsActions({ accountId, reprocessRequestId, toolbarButtonClassName, reprocessOnly = false, creatorCardLayout = false, creatorOptions, summaryHost, creatorReference }: { accountId: string; creatorReference?: string; reprocessRequestId?: string; toolbarButtonClassName?: string; reprocessOnly?: boolean; creatorCardLayout?: boolean; creatorOptions?: ReactNode; summaryHost?: HTMLElement | null }) {
  const router = useRouter();
  const summaryKey = "account:" + accountId;
  const [data, setData] = useState<Summary>();
  const [confirmation, setConfirmation] = useState<{
    token: string | null; identifier: string; platform: string; maxUnits: 0 | 1; windowEnded: boolean; windowClosing: boolean; exhausted: boolean;
  }>();
  const [jobId, setJobId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const endpoint = "/api/profile-analytics/" + accountId;

  useEffect(() => {
    if (reprocessOnly || !/^[0-9a-f-]{36}$/i.test(accountId)) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function read(useCardCache = false) {
      try {
        let next: Summary;
        if (useCardCache) {
          next = await loadCreatorCardPart(summaryKey, "analytics-summary", async () => {
            const response = await fetch(endpoint, { cache: "no-store" });
            if (!response.ok) throw new Error("Could not load analytics summary");
            return response.json() as Promise<Summary>;
          });
        } else {
          const response = await fetch(endpoint + (jobId ? "?request=" + jobId : ""), { signal: controller.signal });
          if (!response.ok) { if (jobId && response.status >= 500) timer = setTimeout(read, 5000); return; }
          next = await response.json();
        }
        if (controller.signal.aborted) return;
        setData(next);
        if (jobId && next.job?.state === "published" && next.report) {
          if (creatorReference) invalidateCreatorCard(creatorReference);
          invalidateCreatorCard(summaryKey);
          router.push(next.report);
        } else if (next.job && progressing.has(next.job.state)) timer = setTimeout(read, 2500);
      } catch {
        if (!controller.signal.aborted && jobId) timer = setTimeout(read, 5000);
      }
    }
    void read(creatorCardLayout && !jobId);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [accountId, creatorCardLayout, creatorReference, endpoint, jobId, router, reprocessOnly, summaryKey]);

  async function submit(intent: "preview" | "confirm" | "reprocess" | "run_approved_pilot") {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent, token: confirmation?.token,
          requestId: intent === "run_approved_pilot" ? data?.job?.id : reprocessRequestId }),
      });
      const result = await response.json();
      if (!response.ok) { setError(result.error); return; }
      if (intent !== "preview") invalidateCreatorCard(summaryKey);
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
  if (!data) return creatorOptions ? <details className="cc2-overflow"><summary aria-label="Creator options">⋯</summary><div>{creatorOptions}</div></details> : null;
  if (toolbarButtonClassName && !data.canGenerate && !data.report && !data.job) return null;
  const inProgress = Boolean(jobId && !data.job) || Boolean(data.job && progressing.has(data.job.state));
  const canRequest = data.canGenerate && !inProgress && data.job?.state !== "uncertain";
  const followers = data.summary?.followers ?? data.summary?.subscribers;
  const savedSummary = data.summary && <>
    {typeof data.summary.displayName === "string" && <p dir="auto">{data.summary.displayName}{data.summary.verified === true && " · Verified"}</p>}
    {typeof data.summary.bio === "string" && <p className="line-clamp-2" dir="auto">{data.summary.bio}</p>}
    {Array.isArray(data.summary.topAudience) && data.summary.topAudience.length > 0 &&
      <p>Top audience countries · {data.summary.topAudience.join(", ")}</p>}
    <p>{[["following", "following"], ["postsCount", "posts"]].map(([key,label]) => typeof data.summary?.[key] === "number"
      ? new Intl.NumberFormat().format(data.summary[key] as number) + " " + label : null).filter(Boolean).join(" · ")}</p>
  </>;
  const reportSummary = !toolbarButtonClassName && <>
    {data.analyzedAt && <span data-card-provenance={creatorCardLayout || undefined} className="basis-full text-xs text-muted-foreground">
      Phyllo · {new Date(data.analyzedAt).toLocaleDateString()}
      {typeof followers === "number" && " · " + new Intl.NumberFormat().format(followers) + (data.summary?.followers == null ? " subscribers" : " followers")}
    </span>}
    {savedSummary && (creatorCardLayout
      ? <details className="cc2-saved-summary basis-full space-y-1 text-xs text-muted-foreground">
          <summary className="cursor-pointer">Saved analytics summary</summary>{savedSummary}
        </details>
      : <div className="basis-full space-y-1 text-xs text-muted-foreground">{savedSummary}</div>)}
  </>;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" data-card-analytics={creatorCardLayout || undefined}>
      {!toolbarButtonClassName && <a className={creatorCardLayout ? "cc2-analytics-primary" : "font-semibold underline"} href={data.view + "?from=creator-card"}
        target="_blank" rel="opener">{creatorCardLayout ? "Profile analytics" : "View Profile Analytics"}</a>}
      {!creatorCardLayout && !toolbarButtonClassName && data.history && <Link className="underline" href={data.history}>Analytics History</Link>}
      {creatorCardLayout && (creatorOptions || data.history || canRequest) && <details className="cc2-overflow">
        <summary aria-label="Creator options">⋯</summary>
        <div>
          {creatorOptions && <p className="cc2-menu-label">This account</p>}
          {creatorOptions}
          {(data.history || canRequest) && <p className="cc2-menu-label">Analytics</p>}
          {data.history && <Link href={data.history}>Analytics History</Link>}
          {canRequest && !confirmation && <button type="button" disabled={busy} onClick={event => {
            event.currentTarget.closest("details")?.removeAttribute("open");
            void submit("preview");
          }}>{data.report ? "Refresh Premium Analytics" : "Get report"}</button>}
        </div>
      </details>}
      {!creatorCardLayout && canRequest && !confirmation && <button type="button" disabled={busy} onClick={() => void submit("preview")} className={toolbarButtonClassName ?? "rounded-md border px-3 py-1.5"}>
        {data.report ? (toolbarButtonClassName ? "Refresh premium analytics" : "Refresh Premium Analytics") : "Get report"}
      </button>}
      {data.job?.approvedPilot && <button type="button" disabled={busy || Boolean(jobId)}
        className={toolbarButtonClassName ?? "rounded-md border px-3 py-1.5"}
        onClick={() => void submit("run_approved_pilot")}>Run approved test · up to 1 credit</button>}
      <Dialog open={Boolean(confirmation)} onOpenChange={open => { if (!open && !busy) setConfirmation(undefined); }}>
        {confirmation && <DialogContent>
          <DialogHeader>
            <DialogTitle>Get report for @{confirmation.identifier}</DialogTitle>
            <DialogDescription>
              {confirmation.platform} · {confirmation.maxUnits === 0
                ? "This refresh uses 0 credits within the 30-day window."
                : <>{confirmation.windowEnded ? "The 30-day free refresh window has ended. " :
                  confirmation.windowClosing ? "The free refresh window is about to close. " : ""}
                  A successful new report uses 1 credit.</>}
            </DialogDescription>
          </DialogHeader>
          {(error || confirmation.exhausted) && <p role="alert">{error || "No credits are available for a new report."}</p>}
          <DialogFooter>
            {data.report ? <Link href={data.report} className="rounded-md border px-3 py-2 text-center"
              onClick={() => setConfirmation(undefined)}>Open saved report · 0 credits</Link> :
              <button type="button" className="rounded-md border px-3 py-2" disabled={busy} onClick={() => setConfirmation(undefined)}>Cancel</button>}
            <button type="button" className="rounded-md bg-primary px-3 py-2 text-primary-foreground" disabled={busy || !confirmation.token}
              onClick={() => void submit("confirm")}>Confirm · {confirmation.maxUnits === 0 ? "0 credits" : "up to 1 credit"}</button>
          </DialogFooter>
        </DialogContent>}
      </Dialog>
      {creatorCardLayout && summaryHost ? createPortal(reportSummary, summaryHost) : reportSummary}
      {reprocessRequestId && <button type="button" disabled={busy} className="rounded-md border px-3 py-1.5" onClick={() => void submit("reprocess")}>Reprocess saved analytics</button>}
      {notice && <span role="status">{notice}</span>}
      {!confirmation && (error || inProgress || (data.job && (data.job.state !== "published" || jobId) && statusLabels[data.job.state])) && <span className="basis-full" role="status">
        {error || (data.job && (data.job.state !== "published" || jobId) && statusLabels[data.job.state]) || "Analysis queued"}
      </span>}
    </div>
  );
}
