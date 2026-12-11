import { instagramReportTemplate, embedInstagramReportImages } from "@/features/profile-analytics/creator-pdf/instagram-report-assets";
import { instagramReportData } from "@/features/profile-analytics/creator-pdf/instagram-report-data";
import { renderInstagramReport } from "@/features/profile-analytics/creator-pdf/instagram-report";
import { renderHtmlToPdf } from "@/lib/io/vendor-io-pdf";
import { analyticsAccess } from "@/lib/profile-analytics/access";
import { apifyRefreshProjection, blendReportSnapshot, newerApifyRefresh, type ApifyRefresh } from "@/lib/profile-analytics/apify-refresh";
import { isUuid } from "@/lib/profile-analytics/config";
import { object, username, type AnalyticsDocument } from "@/lib/profile-analytics/normalize";

export const runtime = "nodejs";
export const maxDuration = 60;

const noCache = { "Cache-Control": "private, no-store" };
const missing = () => new Response("Saved Instagram report not found.", { status: 404, headers: noCache });

export async function GET(request: Request, { params }: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await params;
  const query = new URL(request.url).searchParams;
  const snapshotId = query.get("snapshot");
  if (!snapshotId || !isUuid(snapshotId)) return missing();
  const access = await analyticsAccess(accountId, "read");
  if (!access || access.account.platform !== "instagram") return missing();
  const { db, account } = access;
  const [publication, snapshot, active] = await Promise.all([
    db.from("profile_analytics_requests").select("identifier").eq("account_id", accountId)
      .eq("snapshot_id", snapshotId).eq("state", "published").limit(1).maybeSingle(),
    db.from("ipl_snapshots").select("normalized_snapshot,fetched_at").eq("platform_account_id", accountId)
      .eq("provider", "phyllo").eq("id", snapshotId).maybeSingle(),
    db.from("creator_dna_accounts").select("active_snapshot_id,identity_key:document->>identityKey")
      .eq("platform_account_id", accountId).maybeSingle(),
  ]);
  const accountHandle = username(account.normalized_username || account.handle || "");
  const snapshotIsActive = Boolean(accountHandle) && active.data?.active_snapshot_id === snapshotId
    && active.data.identity_key === "instagram:" + accountHandle;
  if ((!publication.data && !snapshotIsActive) || !snapshot.data?.normalized_snapshot) return missing();

  let document = snapshot.data.normalized_snapshot as AnalyticsDocument;
  const handle = publication.data ? username(publication.data.identifier) : accountHandle;
  const storedHandle = object(object(document.fields).identity).platform_username;
  if (typeof storedHandle !== "string" || username(storedHandle) !== handle) return missing();
  let refreshedAt: string | undefined;
  if (query.get("latest") === "1" && snapshotIsActive) {
    const recent = await db.from("ipl_snapshots").select(apifyRefreshProjection).eq("platform_account_id", accountId)
      .eq("provider", "apify").eq("is_latest", true).eq("snapshot_type", "profile").returns<ApifyRefresh[]>().maybeSingle();
    const refresh = newerApifyRefresh(account, recent.data ?? undefined, snapshot.data.fetched_at);
    if (refresh) {
      const blended = blendReportSnapshot(document, account, refresh);
      document = blended.document;
      refreshedAt = blended.refreshedAt;
    }
  }
  try {
    const report = instagramReportData(document, snapshot.data.fetched_at, handle);
    report.report.apify_refreshed_at = refreshedAt;
    const [template] = await Promise.all([instagramReportTemplate(), embedInstagramReportImages(report)]);
    const html = renderInstagramReport(report, template.css, template.logos);
    const pdf = await renderHtmlToPdf(html, {
      format: "A4", preferCSSPageSize: true, printBackground: true,
      margin: { top: "0mm", right: "0mm", bottom: "0mm", left: "0mm" },
    });
    if (pdf.ok) {
      const filename = handle.replace(/[^a-z0-9_.-]/gi, "") || "creator";
      return new Response(new Uint8Array(pdf.buffer), { headers: {
        ...noCache, "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="Thinkway-Instagram-${filename}-report.pdf"`,
      } });
    }
  } catch {
    // Exports are read-only and can be retried from the saved report.
  }
  return new Response("The PDF is temporarily unavailable. Reopen the saved report to try again.", { status: 503, headers: noCache });
}
