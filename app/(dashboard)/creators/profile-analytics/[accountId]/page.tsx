import Link from "next/link";
import { notFound } from "next/navigation";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { AnalyticsReport } from "@/features/profile-analytics/report";
import { ProfileAnalyticsActions } from "@/features/profile-analytics/actions";
import { analyticsAccess, analyticsReportLink } from "@/lib/profile-analytics/access";
import { isUuid } from "@/lib/profile-analytics/config";
import type { AnalyticsDocument } from "@/lib/profile-analytics/normalize";

type Props = {
  params: Promise<{ accountId: string }>;
  searchParams: Promise<{ snapshot?: string }>;
};
export default async function ProfileAnalyticsPage({ params, searchParams }: Props) {
  const { accountId } = await params;
  const { snapshot } = await searchParams;
  const access = await analyticsAccess(accountId, "read");
  if (!access || (snapshot && !isUuid(snapshot))) notFound();
  const { db, account, auth } = access;
  const [active, history] = await Promise.all([
    db.from("creator_dna_accounts").select("active_snapshot_id").eq("platform_account_id", accountId).maybeSingle(),
    db.from("profile_analytics_requests").select("id,snapshot_id,created_at,identifier")
      .eq("account_id", accountId).eq("state", "published").order("created_at", { ascending: false }),
  ]);
  if (active.error || history.error) throw new Error("Saved analytics are temporarily unavailable");
  const selected = snapshot ?? active.data?.active_snapshot_id;
  const rows = history.data ?? [];
  if (!selected || !rows.some(row => row.snapshot_id === selected)) notFound();
  const admin = selected === active.data?.active_snapshot_id && await analyticsAccess(accountId, "admin");
  const { data: saved, error } = await db.from("ipl_snapshots").select("normalized_snapshot,fetched_at")
    .eq("id", selected).eq("provider", "phyllo").eq("platform_account_id", accountId).maybeSingle();
  if (error || !saved) notFound();
  return <DashboardShell title="Profile Analytics" hidePageHeader platformV6>
    <AnalyticsReport document={saved.normalized_snapshot as AnalyticsDocument}
      reportHref={analyticsReportLink(accountId, selected)}
      accountLabel={account.profile_display_name ?? account.handle ?? account.platform}
      allowContact={auth.roleSlug === "admin" || auth.roleSlug === "super_admin"}
      headerActions={<Link className="text-sm font-medium underline underline-offset-4" href="#history">Analytics History</Link>} />
    <section id="history" className="mt-6 space-y-3 print:hidden">
      <h2 className="text-xl font-semibold">Analytics History</h2>
      <ul className="space-y-2">{rows.map(row => <li key={row.snapshot_id}><Link className="underline"
        href={analyticsReportLink(accountId, row.snapshot_id)} aria-current={row.snapshot_id === selected ? "page" : undefined}>
        {row.created_at.slice(0, 10)} · @{row.identifier}{row.snapshot_id === active.data?.active_snapshot_id ? " · Latest" : ""}
      </Link></li>)}</ul>
      <ProfileAnalyticsActions accountId={accountId} reprocessRequestId={admin ? rows.find(row => row.snapshot_id === selected)?.id : undefined} />
    </section>
  </DashboardShell>;
}
