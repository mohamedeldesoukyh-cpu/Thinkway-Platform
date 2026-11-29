/* ==========================================================================
   Post to Accounting — the integration contract.

   Shapes are taken verbatim from the inspected source and the API route.
   Nothing here invents a field, and every amount stays a STRING until it is
   formatted: these are financial values and must not take a round trip
   through a JS float.
   ========================================================================== */

/** The six document kinds, in the order the existing menu lists them.
 *  `cost` is combined server-side from supplier_invoice and internal_cost. */
export type DocType =
  | 'client_invoice'
  | 'cost'
  | 'client_credit_note'
  | 'vendor_credit_note'
  | 'client_debit_note'
  | 'vendor_debit_note';

export const DOC_TYPES: Array<{ value: DocType; label: string; hint: string }> = [
  { value: 'client_invoice', label: 'Client Invoices', hint: 'Invoices raised to clients' },
  { value: 'cost', label: 'Cost Invoices', hint: 'Supplier invoices and internal costs' },
  { value: 'client_credit_note', label: 'Client CN', hint: 'Credit notes issued to clients' },
  { value: 'vendor_credit_note', label: 'Supplier CN', hint: 'Credit notes received from suppliers' },
  { value: 'client_debit_note', label: 'Client DN', hint: 'Debit notes issued to clients' },
  { value: 'vendor_debit_note', label: 'Supplier DN', hint: 'Debit notes received from suppliers' },
];

export interface Accrual {
  amount: string;
  currency: string;
  reference: string;
}

/** One row of GET /api/accounting/media-posting. */
export interface Row {
  id: string;
  /** the underlying source type, which for `cost` is supplier_invoice or
   *  internal_cost — never assume it equals the filter value */
  type: string;
  number: string;
  date: string;             // ISO, unchanged
  party: string;
  /** internal party code — present in the payload, NOT displayed */
  code: string;
  campaign?: string | null;
  currency: string;
  net: string;
  tax: string;
  total: string;
  eligible: boolean;
  reason: string;
  status: string;
  token: string;
  version: number;
  journal: string | null;
  accruals: Accrual[];
}

export interface QueuePage {
  rows: Row[];
  count: number;
  more: boolean;
}

/* ---- allocations ---- */
export interface AllocationInvoice {
  id: string;
  number: string;
  date: string;
  total: string | number;
  paid: string | number;
  outstanding: string | number;
  allocated: string | number;
  locked: boolean;
}

export interface AllocationData {
  note: {
    number: string;
    currency: string;
    total: string;
    version: number;
    /** the invoice this note was raised against, if any */
    invoice?: string;
  };
  invoices: AllocationInvoice[];
}

/* ---- operations ---- */
export type Operation = 'post' | 'unpost' | 'allocate';

export interface PostBody {
  company: string; type: string; id: string;
  operation: 'post';
  token: string; version: number;
}
export interface UnpostBody {
  company: string; type: string; id: string;
  operation: 'unpost';
  version: number; reason: string; token: string;
}
export interface AllocateBody {
  company: string; type: string; id: string;
  operation: 'allocate';
  version: number;
  /** the route accepts up to 200 lines; amounts are strings with up to 16
   *  whole digits and 2 decimals, and never negative */
  lines: Array<{ id: string; amount: string }>;
}

export interface Permissions {
  /** Media access + finance.read */
  read: boolean;
  /** Media access + Accounting manage + finance.write */
  manage: boolean;
}

/** Everything the page needs from its host. */
export interface PageProps {
  company: string | null;
  /** today in Africa/Cairo, ISO, supplied by the server component */
  today: string;
  permissions: Permissions;
  api: PostingApi;
}

/** The data boundary. The real page talks to /api/accounting/media-posting;
 *  the prototype swaps in a fake that reproduces its behaviour. */
export interface PostingApi {
  browse(q: {
    company: string; type: DocType; from: string; to: string;
    posted: boolean; page: number;
  }): Promise<QueuePage>;
  allocations(q: {
    company: string; type: string; id: string;
  }): Promise<AllocationData>;
  post(body: PostBody): Promise<void>;
  unpost(body: UnpostBody): Promise<void | { documents: Array<{ id: string; type: string }> }>;
  allocate(body: AllocateBody): Promise<void>;
}

export const ALLOCATION_LINE_LIMIT = 200;
export const REASON_MAX = 500;
export const REASON_MIN = 3;
