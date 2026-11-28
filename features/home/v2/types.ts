import type { ReactNode } from "react";
import type { FinanceAlert } from "@/lib/analytics/queries/dashboard-alerts";
import type { HomeDashboardSnapshot } from "@/features/home/queries";
import type { VatLedger } from "@/features/finance/vat/ledger-model";
export type { FinanceAlert, FinanceAlertsPayload } from "@/lib/analytics/queries/dashboard-alerts";
export type { HomeDashboardSnapshot, HomeRecentCampaign, HomeTopVendor } from "@/features/home/queries";
export type { VatLedger } from "@/features/finance/vat/ledger-model";
export type AlertGroup = FinanceAlert['group'];

export const GROUP_ORDER: AlertGroup[] =
  ['collections', 'billing', 'vendor', 'po', 'profitability'];

/** Labels from the existing QUEUE_META, kept so the queue reads the same. */
export const GROUP_LABEL: Record<AlertGroup, string> = {
  collections: 'Collections follow-up',
  billing: 'Unbilled achieved revenue',
  vendor: 'Vendor payment exposure',
  po: 'Purchase orders at limit',
  profitability: 'Low-margin campaigns',
};

/** The filter chips. "All" is first; the rest follow GROUP_ORDER. */
export const GROUP_FILTER_LABEL: Record<AlertGroup, string> = {
  collections: 'Collections',
  billing: 'Billing',
  vendor: 'Vendors',
  po: 'PO',
  profitability: 'Profitability',
};

/** What a group's `amount` actually represents. The existing renderer sums
 *  amounts within a group and labels the result "Exposure", which is only
 *  true for some groups — a PO amount can be remaining headroom, and a
 *  profitability amount can be gross profit. These strings are rendered
 *  beside each group's figure so the number is never mislabelled. */
export const AMOUNT_MEANING: Record<AlertGroup, string> = {
  collections: 'Due-soon and overdue balances, including VAT',
  billing: 'Went-live revenue not yet invoiced, before VAT',
  vendor: 'Vendor amounts outstanding',
  po: 'PO headroom or excess, depending on the alert',
  profitability: 'Gross profit on the affected campaign',
};

/** Groups whose amounts are money owed in the same direction. Only these
 *  may be described with the word "exposure"; the others get their own
 *  wording from AMOUNT_MEANING. */
export const EXPOSURE_GROUPS: AlertGroup[] = ['collections', 'billing', 'vendor'];

export type VatStatus = 'ok' | 'loading' | 'error' | 'forbidden';

export type LoadStatus = 'ok' | 'loading' | 'error' | 'forbidden';

export interface HomeOverviewProps {
  snapshot: HomeDashboardSnapshot | null;
  status: LoadStatus;
  vat: VatLedger | null;
  vatStatus: VatStatus;
  /** ISO timestamp of when this payload was fetched. Labelled "Loaded at",
   *  never "updated at" — the page does not know source freshness. */
  loadedAt: string;
  onRetry?: () => void;
  accountNavigation?: ReactNode;
  /** Slot for the existing CampaignSerialNavigation component. */
  serialNavigation?: ReactNode;
}
