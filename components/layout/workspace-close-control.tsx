"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

const headerRows = [
  ".wr-campaign-minibar.is-visible .wr-campaign-minibar-title",
  '.discovery-workspace-minibar[data-compact="true"] .discovery-workspace-minibar-title',
  ".q-head__nav, .sl-head__nav, .tw-mast > .tw-top, .cs-mh, .tw-ac-topbar-right",
  ".tw-mast .tw-mh",
  "[data-workspace-close-header], [data-dashboard-shell-root] > header",
];

export function WorkspaceCloseControl({ welcomeHref }: { welcomeHref: string }) {
  const marker = useRef<HTMLSpanElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [hide, setHide] = useState(false);

  useEffect(() => {
    const workspace = marker.current?.parentElement;
    if (!workspace) return;
    let frame = 0;
    const update = () => {
      const hasOwnClose = workspace.querySelector('[data-report-toolbar], [data-workspace-preview]');
      const onWelcome = location.pathname === "/explore" && new URLSearchParams(location.search).get("welcome") === "1";
      setHide(Boolean(hasOwnClose) || onWelcome);
      for (const selector of headerRows) {
        const row = Array.from(workspace.querySelectorAll<HTMLElement>(selector)).find(element =>
          !element.closest('[aria-hidden="true"], [role="dialog"]') &&
          element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden"
        );
        if (row) {
          setHost(row);
          return;
        }
      }
      setHost(null);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(workspace, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "data-compact", "aria-hidden"] });
    window.addEventListener("resize", schedule);
    window.addEventListener("popstate", schedule);
    update();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("popstate", schedule);
    };
  }, []);

  const close = hide ? null : (
    <a href={welcomeHref} className="workspace-close-control" data-close-workspace aria-label="Close page" title="Close page">
      <X size={16} aria-hidden="true" />
    </a>
  );
  return <>
    <span ref={marker} hidden />
    {host ? createPortal(close, host) : close}
  </>;
}
