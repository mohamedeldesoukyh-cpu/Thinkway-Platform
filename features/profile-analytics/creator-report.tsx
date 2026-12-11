import type { ReactNode } from "react";
import { PlatformIcon } from "@/lib/performance/platform-icon";
import { CreatorPlatformTabs, PrintDate } from "./report-controls";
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
  toolbar?: ReactNode;
  content: ReactNode;
};

export function CreatorReport({ name, panels, initialAccountId, platformsUnavailable }: {
  name: string;
  panels: CreatorReportPanel[];
  initialAccountId: string;
  platformsUnavailable: boolean;
}) {
  const entries = panels.map(({ id, platform, label, handle, status, toolbar, content }) => ({
    id, status, toolbar, content, option: label,
    label: <><PlatformIcon platform={platform} size="xs" variant="logo" />
      <span title={handle ? "@" + handle + " · " + statusLabels[status] : statusLabels[status]}>
        <strong>{label}</strong>{(status === "missing" || status === "unavailable") &&
          <small className={styles.caption} style={{ display: "block" }}>{statusLabels[status]}</small>}
      </span></>,
  }));

  return <CreatorPlatformTabs panels={entries} initialAccountId={initialAccountId}
    notice={platformsUnavailable && <p role="status" className={styles.caption}>Other linked platforms are temporarily unavailable.</p>}
    printIndex={<div className={styles.printOnly} style={{ paddingBlock: "0 10px", borderBottom: "1px solid var(--line)", breakInside: "avoid" }}>
      <p>Thinkway · Creator Analytics · Exported <PrintDate /></p>
      <h1>{name}</h1>
      <h3>Linked platforms</h3>
      <ul style={{ display: "flex", flexWrap: "wrap", gap: "2px 18px", listStyle: "none", padding: 0 }}>
        {panels.map(panel => <li key={panel.id}>
          <strong>{panel.label}{panel.handle && " · @" + panel.handle}</strong> · {statusLabels[panel.status]}
        </li>)}
      </ul>
    </div>} />;
}
