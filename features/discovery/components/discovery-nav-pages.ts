export type DiscoveryPageKey =
  | "search"
  | "compare"
  | "intelligence"
  | "shortlists"
  | "quotations"
  | "campaign-match"
  | "import";

export const DISCOVERY_NAV_PAGES = [
  { key: "search", href: "/discovery/search", navLabel: "Discovery" },
  { key: "compare", href: "/discovery/compare", navLabel: "Compare" },
  { key: "intelligence", href: "/discovery/intelligence/library", navLabel: "Intelligence" },
  { key: "shortlists", href: "/discovery/shortlists", navLabel: "Shortlists" },
  { key: "quotations", href: "/discovery/quotations", navLabel: "Client Quotations" },
  { key: "campaign-match", href: "/discovery/campaign-match", navLabel: "Campaign Match" },
  { key: "import", href: "/discovery/import", navLabel: "Import Center" },
] as const satisfies ReadonlyArray<{ key: DiscoveryPageKey; href: string; navLabel: string }>;

/** Pack / shell nav active match — Search, Intelligence, Shortlists, Client Quotations, Campaign Match, Import Center. */
export function isDiscoveryNavPageActive(
  activeHref: string,
  page: (typeof DISCOVERY_NAV_PAGES)[number]
): boolean {
  if (activeHref === page.href) return true;
  if (page.key === "intelligence" && activeHref.startsWith("/discovery/intelligence")) {
    return true;
  }
  if (page.key === "shortlists" && activeHref.startsWith("/discovery/shortlists")) {
    return true;
  }
  if (page.key === "quotations" && activeHref.startsWith("/discovery/quotations")) {
    return true;
  }
  if (page.key === "search" && activeHref.startsWith("/discovery/search")) {
    return true;
  }
  if (page.key === "import" && activeHref.startsWith("/discovery/import")) {
    return true;
  }
  if (
    page.key === "campaign-match" &&
    activeHref.startsWith("/discovery/campaign-match")
  ) {
    return true;
  }
  return false;
}
