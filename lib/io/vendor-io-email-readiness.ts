import type { VendorIoRow } from '@/lib/domains/io/types';
import { vendorIoAllowsAction, vendorIoRowToLifecycleSnapshot } from '@/lib/document-lifecycle';
import { hasValidVendorEmail } from './vendor-io-delivery';

/** Readiness for the email action; payment/bank details are not IO requirements. */
export function vendorIoEmailReadiness(row: VendorIoRow): { ready: boolean; reason: string | null } {
  const snapshot = vendorIoRowToLifecycleSnapshot(row);
  if (!vendorIoAllowsAction(snapshot, 'send') && !vendorIoAllowsAction(snapshot, 'resend')) {
    return { ready: false, reason: row.status === 'revision_required' || row.status === 'rejected'
      ? 'Review the changes and generate the updated IO before sending.'
      : 'This IO is accepted, cancelled, archived or superseded. Review its details.' };
  }
  const missing: string[] = [];
  if (!hasValidVendorEmail(row.influencer_email)) missing.push('a valid recipient email');
  if (!row.influencer_id || !row.campaign_header_id) missing.push('creator and campaign details');
  if (!Number.isFinite(Number(row.amount)) || Number(row.amount) < 0 || !row.currency_code?.trim()) missing.push('a valid amount and currency');
  if (!row.document_number || !(row.terms_html?.trim() || row.generated_html_url || row.generated_pdf_url)) missing.push('the generated IO document');
  return missing.length ? { ready: false, reason: `Complete ${missing.join(', ')} before sending.` } : { ready: true, reason: null };
}
