import { loadCreatorProfile } from "./load-creator-profile";

const MAX_ENTRIES = 100;
const FRESH_MS = 45_000;
type Entry = { request: Promise<unknown>; expiresAt: number };
const entries = new Map<string, Entry>();

function creatorKey(reference: string) {
  return reference.includes(":") ? reference : "inf:" + reference;
}

/** The card reuses a short-lived, tab-local read. Never use for banking or payments. */
export function loadCreatorCardPart<T>(reference: string, part: string, load: () => Promise<T>): Promise<T> {
  const key = creatorKey(reference) + "/" + part;
  const existing = entries.get(key);
  if (existing && existing.expiresAt > Date.now()) return existing.request as Promise<T>;

  const entry: Entry = { request: Promise.resolve(), expiresAt: Infinity };
  const request = Promise.resolve().then(load).then(value => {
    if (entries.get(key) === entry) {
      if (value == null) entries.delete(key);
      else entry.expiresAt = Date.now() + FRESH_MS;
    }
    return value;
  }, error => {
    if (entries.get(key) === entry) entries.delete(key);
    throw error;
  });
  entry.request = request;
  entries.delete(key);
  entries.set(key, entry);
  if (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value;
    if (oldest) entries.delete(oldest);
  }
  return request;
}

export function loadCreatorCardProfile(reference: string, surface?: "discovery") {
  return loadCreatorCardPart(reference, surface ? "profile-saved" : "profile", () => loadCreatorProfile(reference, surface));
}

export function invalidateCreatorCard(reference: string) {
  const prefix = creatorKey(reference) + "/";
  for (const key of entries.keys()) if (key.startsWith(prefix)) entries.delete(key);
}
