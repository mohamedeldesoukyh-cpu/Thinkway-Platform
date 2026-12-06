"use client";

import { useEffect, useRef } from "react";

export function useSelectedTabVisibility(overflow: "scroll" | "wrap" = "scroll") {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    if (!list || overflow !== "scroll") return;
    let frame = 0;
    const revealSelected = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const selected = list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"], button[aria-pressed="true"]');
        if (!selected || list.clientWidth === 0) return;
        const bounds = list.getBoundingClientRect();
        const tab = selected.getBoundingClientRect();
        const delta = tab.left < bounds.left ? tab.left - bounds.left
          : tab.right > bounds.right ? tab.right - bounds.right : 0;
        // Move only the tab strip: scrollIntoView also jumps the campaign body.
        if (delta) list.scrollBy({ left: delta, behavior: "instant" });
      });
    };
    const mutations = new MutationObserver(revealSelected);
    mutations.observe(list, { subtree: true, attributes: true, attributeFilter: ["aria-selected", "aria-pressed"], childList: true });
    const resize = new ResizeObserver(revealSelected);
    resize.observe(list);
    revealSelected();
    return () => { mutations.disconnect(); resize.disconnect(); cancelAnimationFrame(frame); };
  }, [overflow]);
  return listRef;
}

