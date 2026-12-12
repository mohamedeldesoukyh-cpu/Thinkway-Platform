import Script from "next/script";

export function WorkspacePageControls({ welcomeHref }: { welcomeHref: string }) {
  return <>
    <link rel="stylesheet" href="/workspace-navigation.css" precedence="workspace-controls" />
    <Script src="/workspace-navigation.js" strategy="afterInteractive" />
    <div className="workspace-page-controls">
      <a href={welcomeHref} data-close-workspace aria-label="Close page" title="Close page">×</a>
    </div>
  </>;
}
