import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ReportSkeleton } from "@/features/profile-analytics/report-controls";

export default function ProfileAnalyticsLoading() {
  return <DashboardShell title="Profile Analytics" hidePageHeader platformV6 mainClassName="bg-white p-0 md:p-0">
    <ReportSkeleton />
  </DashboardShell>;
}
