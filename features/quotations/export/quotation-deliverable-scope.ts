import { descriptionPlainText, descriptionSlice } from '@/lib/quotations/service-description-format';

/** Remove display-only overlap within one offer, keeping custom wording and quantities. */
export function quotationDeliverableScope(rawDescription: string, deliverables: string) {
  const plain = descriptionPlainText(rawDescription || '');
  const heading = plain.match(/^\s*Deliverables\s*[·:]\s*/i)?.[0].length ?? 0;
  const description = descriptionSlice(rawDescription || '', heading, plain.length).trim();
  const key = (value: string) => descriptionPlainText(value).trim().replace(/^[-•]\s*/, '').replace(/(\d)\s*[x×]\s*/gi, '$1×').replace(/\s+/g, ' ').toLowerCase();
  const parts = (value: string) => value.split(/\s+\+\s+|\r?\n/).filter(part => key(part) && key(part) !== '—');
  const written = new Set(parts(descriptionPlainText(description)).map(key));
  const missing = parts(deliverables || '').filter(part => !written.has(key(part)));
  return { description: key(description) === '—' ? '' : description, missing };
}
