"use client";

import { useCallback, useSyncExternalStore } from "react";

const eventName = "quotation-list-layout-change";
const keyFor = (quotationId: string) => `quotation-list-layout:${quotationId}`;
const memory = new Map<string, boolean>();

function subscribe(listener: () => void) {
  window.addEventListener(eventName, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(eventName, listener);
    window.removeEventListener("storage", listener);
  };
}

/** Share the per-quotation preview choice with description editors, including other tabs. */
export function useQuotationListLayout(quotationId?: string) {
  const read = useCallback(() => {
    if (!quotationId) return false;
    try { return localStorage.getItem(keyFor(quotationId)) === "horizontal"; }
    catch { return memory.get(quotationId) ?? false; }
  }, [quotationId]);
  const horizontal = useSyncExternalStore(subscribe, read, () => false);
  const setHorizontal = useCallback((value: boolean) => {
    if (!quotationId) return;
    memory.set(quotationId, value);
    try { localStorage.setItem(keyFor(quotationId), value ? "horizontal" : "cards"); } catch { /* Keep the choice in this tab when storage is unavailable. */ }
    window.dispatchEvent(new Event(eventName));
  }, [quotationId]);
  return [horizontal, setHorizontal] as const;
}
