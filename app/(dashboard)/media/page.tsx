import { DashboardShell } from "@/components/layout/dashboard-shell";
import { DashboardShellUserSlot } from "@/components/layout/dashboard-shell-user-slot";
import { CampaignSerialNavigation } from "@/features/campaigns/components/campaign-serial-navigation";
import { loadVatLedger } from "@/features/finance/vat/ledger-query";
import { getHomeDashboardSnapshot } from "@/features/home/queries";
import { HomeOverview } from "@/features/home/v2/HomeOverview";

export default async function DashboardPage() {
  const [summary, vat] = await Promise.allSettled([
    getHomeDashboardSnapshot(),
    loadVatLedger(),
  ]);
  return (
    <DashboardShell title="Home" description="Influencer marketing operations at a glance."
      platformV6 hidePageHeader immersiveLayout containedMain
      mainClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0 md:p-0">
      <HomeOverview
        snapshot={summary.status === "fulfilled" ? summary.value : null}
        status={summary.status === "fulfilled" ? "ok" : "error"}
        vat={vat.status === "fulfilled" ? vat.value : null}
        vatStatus={vat.status === "fulfilled" ? "ok" : "error"}
        loadedAt={new Date().toISOString()}
        serialNavigation={<CampaignSerialNavigation />}
        accountNavigation={<DashboardShellUserSlot compact />}
      />
    </DashboardShell>
  );
}
