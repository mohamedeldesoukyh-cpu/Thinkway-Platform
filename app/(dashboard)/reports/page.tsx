import { loadBuiltinReportSettings } from "@/features/reports/builtin-report-actions";
import { loadSavedCustomReports } from "@/features/reports/saved-custom-report-actions";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { DashboardShellUserSlot } from "@/components/layout/dashboard-shell-user-slot";
import { PlatformErrorBoundary } from "@/components/platform/error-boundary";
import { ReportsHubView } from "@/features/reports/components/reports-hub-view";

export default async function ReportsPage() {
  const config = await loadBuiltinReportSettings();
  const saved = config.hiddenIds.includes("custom") ? { ok: true as const, reports: [] } : await loadSavedCustomReports();
  return <DashboardShell title="Performance reports" platformV6 hideDesktopHeader hidePageHeader immersiveLayout containedMain
    mainClassName="min-h-0 flex-1 overflow-auto p-0 md:p-0">
    <PlatformErrorBoundary surface="analytics">
      <ReportsHubView settings={config.settings} hiddenIds={config.hiddenIds}
        savedReports={saved.ok ? saved.reports : []} savedViewsError={saved.ok ? undefined : saved.message}
        navigation={<DashboardShellUserSlot compact />} />
    </PlatformErrorBoundary>
  </DashboardShell>;
}
