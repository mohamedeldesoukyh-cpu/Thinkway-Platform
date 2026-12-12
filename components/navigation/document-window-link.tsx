"use client";

import type { ComponentProps } from "react";
import { documentTabDestination } from "@/lib/navigation/document-tab";

/** Keep the originating workspace open when a document opens in another tab. */
export function DocumentWindowLink({ href, children, ...props }: ComponentProps<"a"> & { href: string }) {
  function captureSource(event: { currentTarget: HTMLAnchorElement }) {
    const destination = new URL(href, window.location.origin);
    if (destination.origin !== window.location.origin) return;
    destination.searchParams.set("returnTo", window.location.pathname + window.location.search + window.location.hash);
    event.currentTarget.href = documentTabDestination(destination.toString(), window.location.origin);
  }
  return <a {...props} href={href} target="_blank" rel="noopener noreferrer"
    onClick={event => { captureSource(event); props.onClick?.(event); }}
    onAuxClick={event => { captureSource(event); props.onAuxClick?.(event); }}
    onContextMenu={event => { captureSource(event); props.onContextMenu?.(event); }}
    onFocus={event => { captureSource(event); props.onFocus?.(event); }}>
    {children}
  </a>;
}
