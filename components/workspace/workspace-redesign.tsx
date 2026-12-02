import "@/app/styles/workspace-bundle.css";
import type { ReactNode } from "react";

/** Presentation boundary: existing pages retain their data, actions and state. */
export function WorkspaceRedesign({ children }: { children: ReactNode }) {
  return <div className="twwr">{children}</div>;
}

export function WorkspaceContextHeader({ title, description, actions, children }: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="wr-context-header">
      <div className="wr-context-heading">
        <h1>{title}</h1>
        <div className="wr-context-actions">{actions}</div>
      </div>
      {description ? <p className="wr-context-description">{description}</p> : null}
      {children}
    </header>
  );
}
