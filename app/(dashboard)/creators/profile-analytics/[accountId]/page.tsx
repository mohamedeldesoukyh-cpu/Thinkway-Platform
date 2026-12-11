import Link from "next/link";
import { notFound } from "next/navigation";
import { getDiscoveryShortlists } from "@/features/discovery/queries";
import { CreatorReport, ExportReport, type CreatorReportPanel } from "@/features/profile-analytics/creator-report";
import { AnalyticsReport, ReportFreshness, SavedFacebookProfile } from "@/features/profile-analytics/report";
import { ProfileAnalyticsActions } from "@/features/profile-analytics/actions";
import { ReportShortlist } from "@/features/profile-analytics/report-shortlist";
import styles from "@/features/profile-analytics/report.module.css";
import { analyticsAccess, analyticsReportLink } from "@/lib/profile-analytics/access";
import { apifyRefreshProjection, blendReportSnapshot, newerApifyRefresh, type ApifyRefresh } from "@/lib/profile-analytics/apify-refresh";
import { savedFacebookMetrics } from "@/lib/profile-analytics/facebook-metrics";
import { isUuid } from "@/lib/profile-analytics/config";
import { object, username, type AnalyticsDocument } from "@/lib/profile-analytics/normalize";
import { platformLabel } from "@/lib/campaigns/line-assignment";

type Props = {
  params: Promise<{ accountId: string }>;
  searchParams: Promise<{ snapshot?: string; from?: string }>;
};

type Access = NonNullable<Awaited<ReturnType<typeof analyticsAccess>>>;

async function getRelatedReportLinks({ supabase, db }: Access, report: AnalyticsDocument, platform: string) {
  const audience = object(report.fields.audiences.audience ?? report.fields.audiences.root_audience);
  const handles = [...new Set([audience.lookalikes, report.fields.relatedProfiles.lookalikes].flatMap(group =>
    Array.isArray(group) ? group.map(object).flatMap(row => {
      const handle = row.platform_username ?? row.username;
      return typeof handle === "string" && handle.trim() ? [username(handle)] : [];
    }) : []))];
  const links: Record<string, string> = Object.create(null);
  if (!handles.length) return links;
  const { data: related } = await supabase.from("influencer_platform_accounts").select("id,normalized_username")
    .eq("platform", platform).in("normalized_username", handles.slice(0, 100));
  if (related?.length) {
    const { data: reports } = await db.from("profile_analytics_requests").select("account_id,snapshot_id")
      .in("account_id", related.map(row => row.id)).eq("state", "published").order("created_at", { ascending: false });
    for (const row of related) {
      const match = reports?.find(candidate => candidate.account_id === row.id && candidate.snapshot_id);
      if (row.normalized_username && match?.snapshot_id) links[row.normalized_username] = analyticsReportLink(row.id, match.snapshot_id);
    }
  }
  return links;
}

export default async function ProfileAnalyticsPage({ params, searchParams }: Props) {
  const { accountId } = await params;
  const { snapshot, from } = await searchParams;
  const access = await analyticsAccess(accountId, "read");
  if (!access || (snapshot && !isUuid(snapshot))) notFound();
  const { db, account, auth, supabase } = access;
  const [history, linkedAccounts, creator, shortlists] = await Promise.all([
    db.from("profile_analytics_requests").select("id,snapshot_id,created_at,identifier")
      .eq("account_id", accountId).eq("state", "published").order("created_at", { ascending: false }),
    // Resolve linked account IDs through the signed-in RLS scope before reading premium data.
    account.influencer_id ? supabase.from("influencer_platform_accounts")
      .select("id,platform,handle,normalized_username,profile_display_name,field_sources,metrics_is_manual_override,metrics_source,sync_source,last_synced_at,apify_run_id,avatar_source,avatar_last_synced_at,profile_picture_url")
      .eq("influencer_id", account.influencer_id).neq("id", accountId) : null,
    account.influencer_id ? supabase.from("influencers").select("display_name").eq("id", account.influencer_id).maybeSingle() : null,
    account.influencer_id ? getDiscoveryShortlists() : [],
  ]);
  if (history.error) throw new Error("Saved analytics are temporarily unavailable");
  const rows = history.data ?? [];
  if (snapshot && !rows.some(row => row.snapshot_id === snapshot)) notFound();

  const accounts = [account, ...(linkedAccounts?.data ?? [])]
    .sort((left, right) => left.platform.localeCompare(right.platform)
      || (left.normalized_username ?? "").localeCompare(right.normalized_username ?? "")
      || left.id.localeCompare(right.id));
  const active = await db.from("creator_dna_accounts")
    .select("platform_account_id,active_snapshot_id,identity_key:document->>identityKey")
    .in("platform_account_id", accounts.map(row => row.id));
  const activeByAccount = new Map((active.data ?? []).map(row => [row.platform_account_id, row]));
  const entries = accounts.map(row => {
    const handle = username(row.normalized_username || row.handle || "");
    const current = activeByAccount.get(row.id);
    const identity = row.platform.toLowerCase() + ":" + handle;
    const latest: string | null = handle && current?.identity_key === identity ? current.active_snapshot_id : null;
    const selected = row.id === accountId && snapshot ? snapshot : latest;
    return { row, handle, latest, selected };
  });
  const selectedIds = entries.flatMap(entry => entry.selected ? [entry.selected] : []);
  const selectedAccount = entries.find(entry => entry.row.id === accountId);
  const facebookIds = entries.filter(entry => entry.row.platform === "facebook").map(entry => entry.row.id);
  const refreshIds = entries.filter(entry => entry.selected && (entry.row.id !== accountId || !snapshot)).map(entry => entry.row.id);
  const [saved, admin, facebook, refresh] = await Promise.all([
    selectedIds.length ? db.from("ipl_snapshots").select("id,platform_account_id,normalized_snapshot,fetched_at")
      .eq("provider", "phyllo").in("id", selectedIds) : null,
    selectedAccount?.selected && selectedAccount.selected === selectedAccount.latest && analyticsAccess(accountId, "admin"),
    facebookIds.length ? supabase.from("influencer_platform_accounts")
      .select("id,follower_count,following_count,posts_count,avg_views,avg_likes,avg_comments,engagement_rate,metrics_source,metrics_last_synced_at,metrics_is_manual_override")
      .in("id", facebookIds) : null,
    refreshIds.length ? db.from("ipl_snapshots").select(apifyRefreshProjection)
      .eq("provider", "apify").eq("is_latest", true).eq("snapshot_type", "profile")
      .in("platform_account_id", refreshIds).returns<ApifyRefresh[]>() : null,
  ]);
  const facebookById = new Map((facebook?.data ?? []).map(row => [row.id, savedFacebookMetrics(row)]));
  const savedById = new Map((saved?.data ?? []).map(row => [row.id, row]));
  const explicit = snapshot ? savedById.get(snapshot) : null;
  if (snapshot && saved?.error) throw new Error("Saved analytics are temporarily unavailable");
  if (snapshot && explicit?.platform_account_id !== accountId) notFound();

  const anchorHistory = rows.length > 0 && <section id="history" className={styles.historySection}>
    <h2>Analytics history</h2>
    <ul className="space-y-2">{rows.map(row => <li key={row.snapshot_id}><Link
      href={analyticsReportLink(accountId, row.snapshot_id)} aria-current={row.snapshot_id === selectedAccount?.selected ? "page" : undefined}>
      {row.created_at.slice(0, 10)} · @{row.identifier}{row.snapshot_id === selectedAccount?.latest ? " · Latest" : ""}
    </Link></li>)}</ul>
    {admin && <ProfileAnalyticsActions accountId={accountId}
      reprocessRequestId={rows.find(row => row.snapshot_id === selectedAccount?.selected)?.id} reprocessOnly />}
  </section>;

  const creatorName = creator?.data?.display_name ?? account.profile_display_name ?? account.handle ?? "Creator analytics";
  const refreshByAccount = new Map((refresh?.data ?? []).map(item => [item.platform_account_id, item]));
  const viewedAt = new Date().getTime();
  const panels = await Promise.all(entries.map(async ({ row, handle, selected }): Promise<CreatorReportPanel> => {
    const stored = selected ? savedById.get(selected) : null;
    const savedDocument = stored?.platform_account_id === row.id && stored.normalized_snapshot
      ? stored.normalized_snapshot as AnalyticsDocument : null;
    const apify = newerApifyRefresh(row, refreshByAccount.get(row.id), stored?.fetched_at);
    const blended = savedDocument && apify ? blendReportSnapshot(savedDocument, row, apify) : null;
    const document = blended?.document ?? savedDocument;
    const label = platformLabel(row.platform);
    const ownHistory = row.id === accountId;
    const href = analyticsReportLink(row.id, stored?.id ?? (ownHistory ? snapshot : undefined));
    const historyLink = ownHistory ? "#history" : href + "#history";
    const savedProfile = facebookById.get(row.id);
    const status = document ? "saved" : savedProfile ? "profile"
      : (selected || active.error || (row.platform === "facebook" && facebook?.error) ? "unavailable" : "missing");
    const pdfHref = row.platform === "instagram" && document && stored
      ? "/api/profile-analytics/" + row.id + "/document?snapshot=" + stored.id + (blended?.refreshedAt ? "&latest=1" : "")
      : undefined;
    const actions = (document || savedProfile) && <>
      {account.influencer_id && <ReportShortlist influencerId={account.influencer_id} accountId={row.id} options={shortlists} />}
      <ExportReport href={href} accountId={row.id} pdfHref={pdfHref} />
    </>;
    const toolbar = <>
      <ReportFreshness savedAt={stored?.fetched_at ?? document?.metadata.generatedAt ?? savedProfile?.savedAt} asOf={viewedAt} />
      {(document && (!ownHistory || rows.length > 0)) &&
        <Link className={styles.quietButton} href={historyLink} prefetch={false}>Analytics history</Link>}
      <ProfileAnalyticsActions key={row.id} accountId={row.id} toolbarButtonClassName={styles.outlineButton} />
    </>;
    const content = document && stored
      ? <AnalyticsReport document={document} sectionPrefix={row.id} accountLabel={row.profile_display_name ?? row.handle ?? label}
          platform={row.platform} platformLabel={label} savedAt={stored.fetched_at}
          apifyUpdatedAt={blended?.refreshedAt} apifyEngagement={blended?.engagementRefreshed}
          relatedLinks={await getRelatedReportLinks(access, document, row.platform)}
          allowContact={auth.roleSlug === "admin" || auth.roleSlug === "super_admin"}
          actions={actions} />
      : savedProfile ? <SavedFacebookProfile name={creatorName} handle={handle} actions={actions} {...savedProfile} />
      : <div className={styles.report}><div className={styles.unavailable}>
          <h2>{label}{handle && " · @" + handle}</h2>
          <p>{status === "missing" ? "No saved analytics yet for this account." : "Saved analytics are temporarily unavailable for this account."}</p>
          <div className={styles.headerActions}><ExportReport href={href} /></div>
        </div></div>;
    return { id: row.id, platform: row.platform, label, handle, status, toolbar, pdfHref, content: <>{content}{ownHistory && anchorHistory}</> };
  }));

  return <CreatorReport key={accountId + ":" + (snapshot ?? "")} initialAccountId={accountId} panels={panels}
    name={creatorName}
    closeHref={account.influencer_id ? "/discovery/search?creator=" + encodeURIComponent("inf:" + account.influencer_id) : "/discovery/search"}
    openedFromCard={from === "creator-card"}
    platformsUnavailable={Boolean(linkedAccounts?.error)} />;
}
