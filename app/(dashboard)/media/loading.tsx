import { DashboardShell } from "@/components/layout/dashboard-shell";
import { HomeSkeleton } from "@/features/home/v2/components/states";
import "@/features/home/v2/home.css";

export default function Loading() {
  return (
    <DashboardShell title="Home" platformV6 hidePageHeader immersiveLayout containedMain
      mainClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0 md:p-0">
      <div className="thinkway-home-v2"><div className="thw-main"><HomeSkeleton /></div></div>
    </DashboardShell>
  );
}
