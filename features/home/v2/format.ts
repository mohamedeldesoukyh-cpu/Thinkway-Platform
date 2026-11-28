import { formatPercent } from "@/lib/campaigns/utils";
import { formatDocumentNumberForDisplay } from "@/lib/documents/format-document-number";
/* ==========================================================================
   Display formatting.

   Two rules that are not negotiable on this page:
     · a currency code travels with every amount, and amounts in different
       currencies are never added
     · null is not zero. Zero is a real figure and renders as 0.00; unknown
       renders as an em dash and says so to a screen reader.
   ========================================================================== */

const nf2 = new Intl.NumberFormat('en-US',
  { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** `EGP 1,234,567.00` — matches the existing `money()` in home-page.tsx. */
export const money = (value: number, currency: string): string =>
  `${currency} ${nf2.format(value)}`;

/** The figure alone, for when the currency is carried by a sibling element
 *  so that screen readers and sighted users both still get it. */
export const amount = (value: number): string => nf2.format(value);

/** Compact form for large figures, with the exact value kept for the
 *  accessible name. Never used where the precise number is the point. */
export function compactMoney(value: number): { text: string; exact: string } {
  const abs = Math.abs(value);
  const exact = nf2.format(value);
  if (abs >= 1_000_000) return { text: `${(value / 1e6).toFixed(2)}M`, exact };
  if (abs >= 100_000) return { text: `${(value / 1e3).toFixed(0)}K`, exact };
  return { text: exact, exact };
}

/** Matches the existing formatCompactCount in home-dashboard-pack. */
export function compactCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return count.toLocaleString('en-US');
}

/** Percent. The existing formatPercent is one decimal; zero-revenue
 *  behaviour belongs to the server and is passed through unchanged. */
export const percent = formatPercent;

/** Unknown is a dash, and the dash is explained to assistive tech. */
export const orDash = (
  value: number | null | undefined, render: (n: number) => string,
): string => (value == null || !Number.isFinite(value) ? '—' : render(value));

export const DASH_LABEL = 'not available';

/** `Mon, 28 Nov 26` in the platform's reporting timezone — matches the
 *  existing formatDateLabel. */
export function dateLabel(date: Date): string {
  return date.toLocaleDateString('en-US', {
    timeZone: 'Africa/Cairo',
    weekday: 'long', day: '2-digit', month: 'short', year: '2-digit',
  });
}

/** `Loaded at 14:32` — what the page actually knows. It does not know when
 *  the source system last changed, so it never claims to. */
export function loadedAtLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Loaded';
  return `Loaded at ${d.toLocaleTimeString('en-GB',
    { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' })}`;
}

export const monthLabel = (period: string): string =>
  new Date(`${period}-01T12:00:00Z`).toLocaleDateString('en-GB',
    { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Document numbers are displayed through the app's own formatter; the
 *  prototype reproduces the visible behaviour only (leading zeroes in the
 *  serial are dropped). Integration should import the real one. */
export const documentNumber = formatDocumentNumberForDisplay;

/** URL-encodes every interpolated value, as the brief requires. */
export const route = {
  campaign: (id: string) => `/campaigns/${encodeURIComponent(id)}`,
  vendor: (id: string) => `/vendors/${encodeURIComponent(id)}`,
  reports: (currency: string) =>
    `/reports/overview?currency=${encodeURIComponent(currency)}`,
  vatPeriod: (period: string, country: string, currency: string) =>
    `/finance/vat?period=${encodeURIComponent(period)}`
    + `&country=${encodeURIComponent(country)}`
    + `&currency=${encodeURIComponent(currency)}`,
};
