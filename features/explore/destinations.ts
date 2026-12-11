/** Only real entry points: record-specific reports require choosing a creator/campaign first. */
export const destinations: Record<string, { href: string; permissions: string[] }> = {
  "creator-discovery": { href: "/discovery/search", permissions: ["discovery.read"] },
  shortlists: { href: "/discovery/shortlists", permissions: ["discovery.read"] },
  quotations: { href: "/discovery/quotations", permissions: ["discovery.read"] },
  "creator-analytics": { href: "/campaigns", permissions: ["campaigns.read"] },
  "creator-profile-report": { href: "/discovery/search", permissions: ["discovery.read", "profile_analytics.read"] },
  "campaign-management": { href: "/campaigns", permissions: ["campaigns.read"] },
  "campaign-planning-ai": { href: "/studio", permissions: ["ai.read"] },
  reports: { href: "/reports", permissions: ["finance.read"] },
  finance: { href: "/billing", permissions: ["finance.read"] },
};
