import type { ReactNode } from "react";
import { ChevronDown, Download, Link2 } from "lucide-react";
import { PlatformIcon } from "@/lib/performance/platform-icon";
import { THINKWAY_LOGO_PUBLIC_PATHS } from "@/lib/reports/document/thinkway-report-logo";
import { CreatorPlatformTabs, ReportMenu } from "./report-controls";
import styles from "./report.module.css";

const statusLabels = {
  saved: "Saved analytics",
  profile: "Saved profile metrics",
  missing: "No saved analytics yet",
  unavailable: "Analytics temporarily unavailable",
};

export type CreatorReportPanel = {
  id: string;
  platform: string;
  label: string;
  handle: string;
  status: keyof typeof statusLabels;
  pdfHref?: string;
  toolbar?: ReactNode;
  content: ReactNode;
};

export function PrintHeader({ platform, date, provider }: { platform: string; date?: string | null; provider?: string }) {
  return <div className={styles.printHeader}>
    <div className={styles.printBrand}>
      <img src={THINKWAY_LOGO_PUBLIC_PATHS.light} alt="Thinkway" />
      <strong>Profile Analytics</strong>
    </div>
    <div className={styles.printDetails}>
      <strong>{platform}</strong>
      {date && <span>{provider ? provider + " snapshot saved " : "Saved "}{date}</span>}
      <span>Exported <time data-report-export-date>{new Date().toLocaleDateString("en-GB", { dateStyle: "medium" })}</time></span>
    </div>
  </div>;
}

export function ExportReport({ href, accountId, pdfHref }: { href: string; accountId?: string; pdfHref?: string }) {
  return <ReportMenu href={href} accountId={accountId}>
    <summary data-primary-report-menu className={styles.primaryButton}>Report options <ChevronDown aria-hidden="true" size={14} /></summary>
    <div className={styles.menu} data-report-menu>
      <button type="button" className={styles.menuItem} data-report-action="copy">
        <Link2 aria-hidden="true" /><span><strong>Copy saved report link</strong><small>Opens this snapshot for signed-in teammates only</small></span>
      </button>
      {pdfHref ? <a className={styles.menuItem} href={pdfHref}>
        <Download aria-hidden="true" /><span><strong>Preview compact PDF</strong><small>Uses this saved report, no new credits</small></span>
      </a> : accountId && <button type="button" className={styles.menuItem} data-report-action="selected">
        <Download aria-hidden="true" /><span><strong>Save selected platform as PDF</strong><small>Uses this saved report, no new credits</small></span>
      </button>}
      <button type="button" className={styles.menuItem} data-report-action="all">
        <Download aria-hidden="true" /><span><strong>Save all platforms as PDF</strong><small>Includes every linked platform with saved data</small></span>
      </button>
    </div>
  </ReportMenu>;
}

export function CreatorReport({ name, panels, initialAccountId, platformsUnavailable, closeHref, openedFromCard }: {
  name: string;
  panels: CreatorReportPanel[];
  initialAccountId: string;
  platformsUnavailable: boolean;
  closeHref: string;
  openedFromCard: boolean;
}) {
  const entries = panels.map(({ id, platform, label, handle, status, toolbar, content, pdfHref }) => ({
    id, status, toolbar, content, pdfHref,
    label: <><PlatformIcon platform={platform} size="xs" variant="logo" />
      <span title={handle ? "@" + handle + " · " + statusLabels[status] : statusLabels[status]}>
        <strong>{label}</strong>{(status === "missing" || status === "unavailable") &&
          <small className={styles.caption} style={{ display: "block" }}>{statusLabels[status]}</small>}
      </span></>,
  }));

  return <CreatorPlatformTabs panels={entries} initialAccountId={initialAccountId}
    windowControls={<div role="group" aria-label="Report window controls" data-report-window-controls>
      <button className={styles.outlineButton} type="button" data-report-resize="minimized" aria-label="Minimize report" aria-pressed="false" title="Minimize report">−</button>
      <button className={styles.outlineButton} type="button" data-report-resize="maximized" aria-label="Maximize report" aria-pressed="false" title="Maximize report">□</button>
      <a className={styles.outlineButton} href={closeHref} data-report-close={openedFromCard ? "creator-card" : undefined} aria-label="Close report" title="Close report">×</a>
    </div>}
    options={<><option value="">All platforms</option>{panels.map(panel =>
      <option key={panel.id} value={panel.id}>{panel.label}</option>)}</>}
    notice={platformsUnavailable && <p role="status" className={styles.caption}>Other linked platforms are temporarily unavailable.</p>}
    printIndex={<div className={styles.printOnly} style={{ paddingBlock: "0 10px", borderBottom: "1px solid var(--line)", breakInside: "avoid" }}>
      <PrintHeader platform="All linked platforms" />
      <h1>{name}</h1>
      <h3>Linked platforms</h3>
      <ul style={{ display: "flex", flexWrap: "wrap", gap: "2px 18px", listStyle: "none", padding: 0 }}>
        {panels.map(panel => <li key={panel.id}>
          <strong>{panel.label}{panel.handle && " · @" + panel.handle}</strong> · {statusLabels[panel.status]}
        </li>)}
      </ul>
    </div>} />;
}
