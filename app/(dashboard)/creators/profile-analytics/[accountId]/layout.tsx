import type { ReactNode } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import "@/features/profile-analytics/report-print.css";

export default function ProfileAnalyticsLayout({ children }: { children: ReactNode }) {
  return (
    <DashboardShell title="Profile Analytics" hidePageHeader hideDesktopHeader platformV6
      mainClassName="profile-analytics-main bg-white p-0 md:p-0">
      {/* Keep these route-only styles out of the shared application bundle. */}
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/profile-analytics-screen.css" precedence="report-theme" />
      <script src="/profile-analytics-window.js" async />
      {children}
    </DashboardShell>
  );
}
