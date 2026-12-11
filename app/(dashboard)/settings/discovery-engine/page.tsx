import { notFound } from "next/navigation";

import { EnvironmentBadgeSlot } from "@/components/environment/environment-badge-slot";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { PlatformErrorBoundary } from "@/components/platform/error-boundary";
import { requirePermission } from "@/lib/auth/permissions-server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DiscoveryEngineSettingsSection } from "@/features/discovery/control-center/components/discovery-engine-settings-section";
import { ApifyOperations, CreatorDnaHealth, DiscoveryControlOverview } from "@/features/discovery/control-center/components/control-center-overview";
import { DiscoverySuiteMasthead } from "@/features/discovery/components/design-system/discovery-suite-masthead";
import { loadDiscoveryControlCenter } from "@/features/discovery/control-center/queries";
import { ProfileAnalyticsControlCenter } from "@/features/profile-analytics/control-center";
import { loadPhylloControlCenter } from "@/features/profile-analytics/control-center-data";
import "./control-center.css";

export const metadata = { title: "Discovery Control Center" };

async function getAuthorizedPhylloData() {
  const db = await createSupabaseServerClient();
  const auth = await requirePermission(db, "profile_analytics.admin");
  return "error" in auth ? null : loadPhylloControlCenter();
}

export default async function DiscoveryEngineSettingsPage() {
  const [discovery, phyllo] = await Promise.all([loadDiscoveryControlCenter(), getAuthorizedPhylloData()]);
  if (!discovery && !phyllo) notFound();

  return <DashboardShell title="Discovery Control Center" hidePageHeader hideDesktopHeader mainClassName="!p-0 dcc-main">
    <PlatformErrorBoundary surface="generic">
      <header className="dcc-mast">
        <DiscoverySuiteMasthead
          title="Discovery Control Center"
          appearance="campaign"
          className="dcc-mast-shell"
          freezeOnScroll={false}
          hideJump
          trailing={<EnvironmentBadgeSlot />}
          titleSlot={<div className="dcc-mast-copy">
            <p>Administration</p>
            <h1>Discovery Control Center</h1>
            <span>Provider health, creator intelligence and spending controls</span>
          </div>}
        />
      </header>
      <div className="dcc">
        <DiscoveryEngineSettingsSection
          settings={discovery?.settings}
          overview={<DiscoveryControlOverview discovery={discovery} phyllo={phyllo} />}
          phyllo={phyllo ? <ProfileAnalyticsControlCenter data={phyllo} /> : undefined}
          apify={discovery ? <ApifyOperations data={discovery} /> : undefined}
          dna={discovery ? <CreatorDnaHealth data={discovery} /> : undefined}
        />
      </div>
    </PlatformErrorBoundary>
  </DashboardShell>;
}
