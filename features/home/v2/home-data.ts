/* ==========================================================================
   Selectors. Pure functions over the existing contracts — no fetching, no
   finance maths of its own.

   Everything derived here is already derivable from the snapshot the
   server sends. Where the existing renderer derives something, the formula
   is reproduced exactly and the line says so.
   ========================================================================== */
import type {
  AlertGroup, FinanceAlert, HomeDashboardSnapshot,
} from './types';
import { EXPOSURE_GROUPS, GROUP_LABEL, GROUP_ORDER } from './types';

/* ------------------------------------------------------- the metrics -- */

/** Actual cost, exactly as the present renderer derives it. */
export const actualCost = (s: HomeDashboardSnapshot): number =>
  s.recognized_cost ?? (s.total_revenue - s.gross_profit - (s.revenue_share ?? 0));

/** Existing displayed headroom. Capped at zero on purpose — the over-limit
 *  case is carried by text, not by a negative figure. */
export const poHeadroom = (s: HomeDashboardSnapshot): number =>
  Math.max(0, s.po_total - s.po_consumed);

export const poOverBy = (s: HomeDashboardSnapshot): number =>
  Math.max(0, s.po_consumed - s.po_total);

export const isPoOverLimit = (s: HomeDashboardSnapshot): boolean =>
  s.po_consumed > s.po_total;

/* ------------------------------------------------------ the focus ----- */

export interface Focus {
  /** which rule fired, so the handoff and the UI can both name it */
  reason: 'unbilled' | 'outstanding' | 'clear';
  headline: string;
  /** the figure behind the headline, or null when there is none */
  value: number | null;
  /** why this is the thing being shown */
  because: string;
  action: { label: string; href: string } | null;
  secondary: { label: string; href: string };
}

/** Existing priority, preserved: unbilled revenue first, then outstanding
 *  invoices, then neither.
 *
 *  The brief proposes choosing by alert severity first with a deterministic
 *  tie-breaker. That is a BEHAVIOUR CHANGE and is NOT implemented here —
 *  see FUTURE-CONCEPTS.md. What did change is the wording: the existing
 *  "No unbilled or outstanding client balance" is scoped to the finance
 *  queue rather than implying the business is healthy. */
export function selectFocus(s: HomeDashboardSnapshot): Focus {
  const billingCount = s.alerts?.by_group.billing.length ?? 0;

  if (s.unbilled > 0) {
    return {
      reason: 'unbilled',
      headline: 'Went-live revenue is ready to invoice',
      value: s.unbilled,
      because: billingCount > 0
        ? `${billingCount} campaign${billingCount === 1 ? '' : 's'} ${billingCount === 1 ? 'has' : 'have'} live revenue `
          + 'remaining to invoice.'
        : 'Went-live revenue exceeds invoiced revenue, calculated per campaign.',
      action: { label: 'Review billing', href: '/billing' },
      secondary: { label: 'All finance alerts', href: '/dashboard' },
    };
  }

  if (s.outstanding_revenue > 0) {
    return {
      reason: 'outstanding',
      headline: 'Client invoices are awaiting payment',
      value: s.outstanding_revenue,
      because: s.overdue.count > 0
        ? `${s.overdue.count} of them ${s.overdue.count === 1 ? 'is' : 'are'} past due.`
        : 'Issued invoice balances less payments, including VAT.',
      action: s.overdue.count > 0
        ? { label: 'Chase overdue', href: '/collections?tab=overdue' }
        : { label: 'Open collections', href: '/collections' },
      secondary: { label: 'All finance alerts', href: '/dashboard' },
    };
  }

  return {
    reason: 'clear',
    /* scoped to the queue. The finance queue being empty says nothing
       about the rest of the business, and the headline must not pretend
       otherwise. */
    headline: s.alerts.alerts.length > 0 ? 'Review your remaining finance alerts' : 'Your finance queue is clear',
    value: null,
    because: 'No unbilled went-live revenue and no outstanding client '
      + 'balance. Other workspaces are not covered by this check.',
    action: null,
    secondary: { label: 'All finance alerts', href: '/dashboard' },
  };
}

/* ------------------------------------------------- the attention queue - */

export interface QueueGroup {
  group: AlertGroup;
  /** the category name — never the first alert's title */
  label: string;
  count: number;
  /** the strongest severity present in the group */
  severity: FinanceAlert['severity'];
  /** sum of amounts WITHIN this group only */
  total: number | null;
  /** true when "exposure" is an honest word for this group's total */
  isExposure: boolean;
  /** a category-level sentence, not the first alert's description */
  summary: string;
  /** where the category as a whole opens */
  href: string;
  items: FinanceAlert[];
}

const SEVERITY_RANK: Record<FinanceAlert['severity'], number> =
  { danger: 3, warning: 2, info: 1 };

const GROUP_HREF: Record<AlertGroup, string> = {
  collections: '/collections',
  billing: '/billing',
  vendor: '/vendors',
  po: '/finance/po-tracker',
  profitability: '/dashboard',
};

export function buildQueue(s: HomeDashboardSnapshot): QueueGroup[] {
  return GROUP_ORDER.map(group => {
    const items = s.alerts?.by_group[group] ?? [];
    if (items.length === 0) return null;

    const withAmount = items.filter(i => typeof i.amount === 'number');
    const total = group !== 'po' && withAmount.length
      ? withAmount.reduce((n, i) => n + (i.amount ?? 0), 0)
      : null;

    const severity = items.reduce<FinanceAlert['severity']>(
      (worst, i) => (SEVERITY_RANK[i.severity] > SEVERITY_RANK[worst]
        ? i.severity : worst), 'info');

    return {
      group,
      label: GROUP_LABEL[group],
      count: items.length,
      severity,
      total,
      isExposure: EXPOSURE_GROUPS.includes(group),
      summary: items.length === 1
        ? items[0]!.description
        /* a category-level sentence. Labelling an aggregate with the first
           campaign's title is the bug this replaces. */
        : `${items.length} ${group === 'po' ? 'purchase orders' : 'items'} in this category`,
      href: items.length === 1 ? items[0]!.href : GROUP_HREF[group],
      items,
    };
  }).filter((g): g is QueueGroup => g != null);
}

export const alertCount = (s: HomeDashboardSnapshot): number =>
  s.alerts?.alerts.length ?? 0;

/** Filtering is presentation only: it narrows what is drawn from the
 *  already-loaded array and never refetches or mutates. */
export const filterQueue = (
  queue: QueueGroup[], filter: AlertGroup | 'all',
): QueueGroup[] => (filter === 'all' ? queue : queue.filter(g => g.group === filter));

/** Counts for the filter chips, from the loaded array. */
export function filterCounts(s: HomeDashboardSnapshot):
Record<AlertGroup | 'all', number> {
  const out = { all: alertCount(s) } as Record<AlertGroup | 'all', number>;
  for (const g of GROUP_ORDER) out[g] = s.alerts?.by_group[g].length ?? 0;
  return out;
}

/* ------------------------------------------------------------- VAT ---- */

export { accumulatedVatMonths } from "@/features/finance/vat/ledger-model";
import type { accumulatedVatMonths } from "@/features/finance/vat/ledger-model";
type VatMonthAccumulated = ReturnType<typeof accumulatedVatMonths>[number];

/** The most recent row per country+currency pair — the existing `latest`
 *  derivation in home-vat-card. */
export const latestVatBalances = (
  rows: VatMonthAccumulated[],
): VatMonthAccumulated[] => rows.filter((row, i) =>
  rows.findIndex(o => o.country === row.country && o.currency === row.currency) === i);
