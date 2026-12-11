import type { UnifiedCreatorResult } from "@/lib/creators/types";

const pending = new Map<string, Promise<UnifiedCreatorResult | null>>();

/** Profile reads run independently of queued Server Actions (save/enrichment). */
export function loadCreatorProfile(reference: string, surface?: "discovery"): Promise<UnifiedCreatorResult | null> {
  const trimmed = reference.trim();
  if (!trimmed) return Promise.resolve(null);
  const id = trimmed.includes(":") ? trimmed : `inf:${trimmed}`;
  const key = surface ? id + "?surface=" + surface : id;
  const existing = pending.get(key);
  if (existing) return existing;
  const request = fetch(`/api/creators/${encodeURIComponent(id)}/profile${surface ? "?surface=" + surface : ""}`, { cache: "no-store" })
    .then(async response => {
      if (response.status === 404) return null;
      if (!response.ok) throw new Error("Could not load creator profile");
      return response.json() as Promise<UnifiedCreatorResult>;
    }).finally(() => { if (pending.get(key) === request) pending.delete(key); });
  pending.set(key, request);
  return request;
}
