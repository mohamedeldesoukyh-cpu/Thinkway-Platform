import Script from "next/script";
import { WorkspaceCloseControl } from "./workspace-close-control";

export function WorkspacePageControls({ welcomeHref }: { welcomeHref: string }) {
  return <>
    <link rel="stylesheet" href="/workspace-navigation.css" precedence="workspace-controls" />
    <Script src="/workspace-navigation.js" strategy="afterInteractive" />
    <WorkspaceCloseControl welcomeHref={welcomeHref} />
  </>;
}
