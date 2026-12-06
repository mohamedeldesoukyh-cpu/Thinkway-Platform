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
  return accountingDisplayText(formatDocumentReferences(value))
    .replace(/\s*[·•]\s*Option\s+\d+(?=\s*(?:[·•/]|$))/gi, '')
    .replace(/\b(Instagram|TikTok|Facebook|YouTube)\s+(?:(?:instagram|tiktok|facebook|youtube)_)?(reels?|stories|story|videos?|posts?|shorts?|boosting|mirrored_tt|mirrored_ig|carousel|photo)(?=\s|#|$)/gi,
      (_, platform: string, type: string) => {
        const code = ({ instagram: 'IG', tiktok: 'TT', facebook: 'FB', youtube: 'YT' } as Record<string, string>)[platform.toLowerCase()];
        const label = type.toLowerCase().startsWith('mirrored_') ? 'Mirrored' : type[0].toUpperCase() + type.slice(1).toLowerCase();
        return `${code} ${label}`;
      });
}
