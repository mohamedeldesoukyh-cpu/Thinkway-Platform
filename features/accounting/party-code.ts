import { formatDocumentReferences } from '@/lib/documents/format-document-number';

/** Remove scraped Instagram title noise from displayed accounting text only. */
export function accountingDisplayText(value: string): string {
  return value.replace(/(?:\s*\(@[\w.]+\))?\s*[•·]\s*Instagram\s+photos\s+and\s+videos(?=\s*(?:\/|$))/gi, '');
}

/** Accounting presentation only: retain the shared identifier in storage. */
export function partyCode(value: string | null | undefined): string {
  return accountingDisplayText(value ?? '').replace(/^(?:CLT|CLI|INF|VND|VEN)-(?=\d+(?:$| · ))/i, '').replace(/^0+(?=\d)/, '');
}
export function accountingDocumentText(value: string): string {
  return accountingDisplayText(formatDocumentReferences(value));
}
