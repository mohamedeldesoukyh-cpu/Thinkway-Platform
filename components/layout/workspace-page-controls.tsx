import Script from "next/script";

export function WorkspacePageControls({ welcomeHref }: { welcomeHref: string }) {
  return <>
    <link rel="stylesheet" href="/workspace-navigation.css" precedence="workspace-controls" />
    <Script src="/workspace-navigation.js" strategy="afterInteractive" />
    <span hidden data-workspace-close-fallback={welcomeHref} />
  </>;
}
