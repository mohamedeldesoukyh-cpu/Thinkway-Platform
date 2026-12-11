import Link from "next/link";
import { notFound } from "next/navigation";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getDiscoveryShortlists } from "@/features/discovery/queries";
import { AnalyticsReport } from "@/features/profile-analytics/report";
import { ProfileAnalyticsActions } from "@/features/profile-analytics/actions";
import { ReportShortlist } from "@/features/profile-analytics/report-shortlist";
import styles from "@/features/profile-analytics/report.module.css";
import { analyticsAccess, analyticsReportLink } from "@/lib/profile-analytics/access";
import { isUuid } from "@/lib/profile-analytics/config";
import { object, username, type AnalyticsDocument } from "@/lib/profile-analytics/normalize";
import { platformLabel } from "@/lib/campaigns/line-assignment";

type Props = {
  params: Promise<{ accountId: string }>;
  searchParams: Promise<{ snapshot?: string }>;
};
export default async function ProfileAnalyticsPage({ params, searchParams }: Props) {
  const { accountId } = await params;
  const { snapshot } = await searchParams;
  const access = await analyticsAccess(accountId, "read");
  if (!access || (snapshot && !isUuid(snapshot))) notFound();
  const { db, account, auth, supabase } = access;
  const [active, history] = await Promise.all([
    db.from("creator_dna_accounts").select("active_snapshot_id").eq("platform_account_id", accountId).maybeSingle(),
    db.from("profile_analytics_requests").select("id,snapshot_id,created_at,identifier")
      .eq("account_id", accountId).eq("state", "published").order("created_at", { ascending: false }),
  ]);
  if (active.error || history.error) throw new Error("Saved analytics are temporarily unavailable");
  const selected = snapshot ?? active.data?.active_snapshot_id;
  const rows = history.data ?? [];
  if (!selected || !rows.some(row => row.snapshot_id === selected)) notFound();
  const [admin, { data: saved, error }, shortlists] = await Promise.all([
    selected === active.data?.active_snapshot_id && analyticsAccess(accountId, "admin"),
    db.from("ipl_snapshots").select("normalized_snapshot,fetched_at")
      .eq("id", selected).eq("provider", "phyllo").eq("platform_account_id", accountId).maybeSingle(),
    account.influencer_id ? getDiscoveryShortlists() : [],
  ]);
  if (error || !saved) notFound();
  const report = saved.normalized_snapshot as AnalyticsDocument;
  const audience = object(report.fields.audiences.audience ?? report.fields.audiences.root_audience);
  const handles = [...new Set([audience.lookalikes, report.fields.relatedProfiles.lookalikes].flatMap(group =>
    Array.isArray(group) ? group.map(object).flatMap(row => {
      const handle = row.platform_username ?? row.username;
      return typeof handle === "string" && handle.trim() ? [username(handle)] : [];
    }) : []))];
  const links: Record<string, string> = Object.create(null);
  if (handles.length) {
    // Scope candidate accounts through the same signed-in RLS lookup as analyticsAccess.
    const { data: related } = await supabase.from("influencer_platform_accounts").select("id,normalized_username")
      .eq("platform", account.platform).in("normalized_username", handles.slice(0, 100));
    if (related?.length) {
      const { data: reports } = await db.from("profile_analytics_requests").select("account_id,snapshot_id")
        .in("account_id", related.map(row => row.id)).eq("state", "published").order("created_at", { ascending: false });
      for (const row of related) {
        const match = reports?.find(candidate => candidate.account_id === row.id && candidate.snapshot_id);
        if (row.normalized_username && match?.snapshot_id) links[row.normalized_username] = analyticsReportLink(row.id, match.snapshot_id);
      }
    }
  }

  return <DashboardShell title="Profile Analytics" hidePageHeader platformV6 mainClassName="bg-white p-0 md:p-0">
    <AnalyticsReport document={report} reportHref={analyticsReportLink(accountId, selected)}
      accountLabel={account.profile_display_name ?? account.handle ?? account.platform} platform={account.platform}
      platformLabel={platformLabel(account.platform)} savedAt={saved.fetched_at} relatedLinks={links}
      allowContact={auth.roleSlug === "admin" || auth.roleSlug === "super_admin"}
      shortlistAction={account.influencer_id ? <ReportShortlist influencerId={account.influencer_id} accountId={accountId} options={shortlists} /> : undefined}
      headerActions={<><Link className={styles.quietButton} href="#history">Analytics history</Link>
        <ProfileAnalyticsActions accountId={accountId} reportToolbar /></>} />
    <section id="history" className={styles.historySection}>
      <h2>Analytics history</h2>
      <ul className="space-y-2">{rows.map(row => <li key={row.snapshot_id}><Link
        href={analyticsReportLink(accountId, row.snapshot_id)} aria-current={row.snapshot_id === selected ? "page" : undefined}>
        {row.created_at.slice(0, 10)} · @{row.identifier}{row.snapshot_id === active.data?.active_snapshot_id ? " · Latest" : ""}
      </Link></li>)}</ul>
      {admin && <ProfileAnalyticsActions accountId={accountId} reprocessRequestId={rows.find(row => row.snapshot_id === selected)?.id} reprocessOnly />}
    </section>
  </DashboardShell>;
}
