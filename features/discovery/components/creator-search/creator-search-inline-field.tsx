
import { useEffect, useRef, useState } from "react";
import { createSearchDebouncer } from "./creator-search-timing";

import { normalizeDiscoverySearchQuery } from "@/lib/discovery/creator-search-query";

import {
  clearDiscoverySearchDraft,
  readDiscoverySearchDraft,
  writeDiscoverySearchDraft,
} from "./creator-search-draft-storage";

function normalizeSearchDraft(value: string): string {
  const normalized = /^https?:\/\//i.test(value.trim()) || value.trim().startsWith("@") ? normalizeDiscoverySearchQuery(value) : value.trim();
  return normalized || value;
}

type Props = {
  searchQuery: string;
  onDebouncedSearchChange: (value: string) => void;
  onSearchSubmit: (value: string) => void;
  loading?: boolean;
};

/** Pack `.tw-search` field — always visible in the Creators card header. */
export function CreatorSearchInlineField({
  searchQuery,
  onDebouncedSearchChange,
  onSearchSubmit,
  loading,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(
    () => searchQuery.trim() || readDiscoverySearchDraft()
  );
  const [debouncer] = useState(() => createSearchDebouncer());
  const [previousQuery, setPreviousQuery] = useState(searchQuery);
  if (previousQuery !== searchQuery) { setPreviousQuery(searchQuery); setDraft(searchQuery); }
  useEffect(() => () => debouncer.cancel(), [debouncer]);

  useEffect(() => {
    debouncer.cancel();
    if (!searchQuery.trim()) clearDiscoverySearchDraft();
    else writeDiscoverySearchDraft(searchQuery);
  }, [searchQuery, debouncer]);

  function apply(next: string) {
    const normalized = normalizeSearchDraft(next);
    setDraft(normalized);
    writeDiscoverySearchDraft(normalized);
    debouncer.submit(() => onSearchSubmit(normalized));
  }

  return (
    <span className="tw-search" style={{ flex: "0 0 230px", position: "relative" }}>
      <svg viewBox="0 0 24 24" aria-hidden>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4.3-4.3" />
      </svg>
      <input
        ref={inputRef}
        style={{ paddingRight: 30 }}
        className="tw-in"
        value={draft}
        placeholder="Search creators…"
        autoComplete="off"
        spellCheck={false}
        aria-label="Search creators"
        aria-busy={loading || undefined}
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          writeDiscoverySearchDraft(next);
          // Publish edits immediately so stale results disappear before the
          // workspace debounces the network request (including an empty query).
          debouncer.cancel();
          onDebouncedSearchChange(next);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            apply(draft);
          }
        }}
      />
      {draft ? <button type="button" aria-label="Clear creator search" title="Clear search"
        style={{ position: "absolute", right: 4, top: "50%", transform: "translateY(-50%)", width: 26, height: 26, background: "transparent", border: 0 }}
        onClick={() => { debouncer.cancel(); setDraft(""); clearDiscoverySearchDraft(); onDebouncedSearchChange(""); inputRef.current?.focus(); }}>×</button> : null}
    </span>
  );
}
