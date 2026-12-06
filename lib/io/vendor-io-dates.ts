import { plannedPostingDate, validPostingDate } from '@/lib/campaigns/planned-posting-date';
import type { VendorIoRow } from '@/lib/domains/io/types';

export type IoPublishingDate = { date: string; kind: 'actual' | 'scheduled'; label: string };
type DatedDeliverable = { platform?: string; deliverable_type?: string; live_date?: string | null; metadata?: Record<string, unknown> | null };
export function vendorIoPublishingDates(deliverables: DatedDeliverable[]): IoPublishingDate[] {
  const dates = new Map<string, IoPublishingDate>();
  for (const item of deliverables) {
    const actual = item.live_date && validPostingDate(item.live_date) ? item.live_date : null;
    const planned = plannedPostingDate(item.metadata);
    const date = actual ?? (planned && validPostingDate(planned) ? planned : null);
    if (!date) continue;
    const kind = actual ? 'actual' : 'scheduled';
    const key = `${kind}:${date}`;
    const label = [item.platform, item.deliverable_type].filter(Boolean).join(' · ');
    const existing = dates.get(key);
    if (existing) existing.label = [...new Set([existing.label, label].filter(Boolean))].join(', ');
    else dates.set(key, { date, kind, label });
  }
  return [...dates.values()].sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
}

export function formatIoDate(date: string): string {
  return validPostingDate(date) ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`)) : '—';
}

type PaymentDate = { date: string | null; kind: 'actual' | 'scheduled' | null; reason: string };
/** Display estimate only. Never overwrites an Accounting invoice's contractual due date. */
export function vendorIoPaymentDate(row: Pick<VendorIoRow, 'publishing_dates' | 'supplier_invoice_dates' | 'special_payment_terms' | 'vendor_payment_terms'>, override?: string): PaymentDate {
  const terms = (override ?? row.special_payment_terms?.trim() ?? '').trim() || (override === undefined ? row.vendor_payment_terms?.trim() : '') || '';
  const missing = (reason: string): PaymentDate => ({ date: null, kind: null, reason });
  if (!terms) return missing('Set payment terms to calculate a date.');
  // Only explicit supported schedules are calculated; free text is never guessed.
  const invoice = terms.match(/^net[ _](15|30|45|60|90)(?: days(?: from invoice)?)?$/i);
  const publication = terms.match(/^(?:net )?(\d{1,3}) days (?:from|after) (?:publication|publishing)$/i);
  const onPublication = /^(?:due )?on (?:publication|publishing)$/i.test(terms);
  if (!invoice && !publication && !onPublication) return missing(/advance|completion/i.test(terms) ? 'Payment follows the agreed milestone; no fixed date is set.' : /receipt/i.test(terms) ? 'Receipt date is needed to calculate payment.' : 'Custom terms: confirm the payment date separately.');
  const basis = invoice ? [...new Set((row.supplier_invoice_dates ?? []).filter(validPostingDate))]
    : [...new Set((row.publishing_dates ?? []).map(item => item.date).filter(validPostingDate))];
  if (!basis.length) return missing(invoice ? 'Supplier invoice date is not available.' : 'Add a scheduled or actual publishing date.');
  if (basis.length > 1) return missing(invoice ? 'Multiple supplier invoice dates; check each invoice.' : 'Multiple publishing dates; specify which date the payment follows.');
  const days = Number(invoice?.[1] ?? publication?.[1] ?? 0);
  const base = new Date(`${basis[0]}T12:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  const scheduled = !invoice && (row.publishing_dates ?? []).some(item => item.date === basis[0] && item.kind === 'scheduled');
  return { date: base.toISOString().slice(0, 10), kind: scheduled ? 'scheduled' : 'actual', reason: `${days ? `${days} days after` : 'On'} ${invoice ? 'supplier invoice' : scheduled ? 'scheduled publishing' : 'actual publication'} · ${formatIoDate(basis[0])}. Calculated from IO terms.` };
}
