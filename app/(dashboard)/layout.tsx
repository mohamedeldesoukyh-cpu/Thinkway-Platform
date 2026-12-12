import { Suspense } from "react";

import { DashboardProviders } from "@/components/layout/dashboard-providers";
import { CollapsibleAppSidebar } from "@/components/layout/collapsible-app-sidebar";
import { DashboardSidebarAuth } from "@/components/layout/dashboard-sidebar-auth";
import { InternalWorkspaceGate } from "@/components/layout/internal-workspace-gate";
import { NavigationLoadingProvider } from "@/components/layout/navigation-loading-provider";
import { ThinkwayRouteLoading } from "@/components/layout/thinkway-page-loader";
import { MobileAppNavigation } from "@/components/layout/mobile-app-navigation";
import { DashboardShellUserSlot } from "@/components/layout/dashboard-shell-user-slot";
import { WorkspacePageControls } from "@/components/layout/workspace-page-controls";

/**
 * Dashboard-only design systems (not loaded on login / portals):
 * - platform v6: lists, entity workspaces, KPI strips
 * - campaign workspace: operational tables, campaign/quotation/IO chrome
 */
import "@/app/thinkway-platform-v6.css";
import "@/app/styles/enterprise-tabs.css";
import "@/app/styles/campaign-workspace.css";
import "@/app/styles/sidebar-suite.css";

/** Manual live Apify refresh runs inline in the server action (not the worker). */
export const maxDuration = 300;

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <InternalWorkspaceGate>
      <DashboardProviders>
        <div className="relative flex h-full min-h-0 bg-background text-foreground">
          {/*
            Overflow lives on the main column only — not the shell — so the
            rounded shell does not clip the left sidebar tip / expanded panel.
          */}
          <div className="thinkway-platform-shell flex h-full min-h-0 min-w-0 flex-1">
            <Suspense
              fallback={<CollapsibleAppSidebar userEmail={null} />}
            >
              <DashboardSidebarAuth />
            </Suspense>
            <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden transition-all duration-300 ease-in-out">
              <Suspense fallback={null}><MobileAppNavigation account={<DashboardShellUserSlot compact inSidebar={false} />} /></Suspense>
              <WorkspacePageControls welcomeHref="/explore?welcome=1" />
              <NavigationLoadingProvider>
                <Suspense fallback={<ThinkwayRouteLoading />}>
                  {children}
                </Suspense>
              </NavigationLoadingProvider>
            </div>
          </div>
        </div>
      </DashboardProviders>
    </InternalWorkspaceGate>
  );
}
