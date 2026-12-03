import { descriptionHtml, descriptionPlainText } from "@/lib/quotations/service-description-format";
// Reserve space for both offer prices and platform metrics in the original card.
export const DESCRIPTION_MAX_CHARACTERS = 400;
export const DESCRIPTION_MAX_LINES = 6;

/** Measure wrapping, not just newline characters, using the report's text width. */
export function descriptionCardLimitError(value: string): string | null {
  const basic = descriptionLimitError(value);
  if (basic || typeof document === 'undefined') return basic;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-10000px;top:0;visibility:hidden;width:178px;padding:0;border:0;font-size:10px;font-weight:600;line-height:13px;white-space:pre-wrap;overflow-wrap:anywhere;box-sizing:content-box;';
  probe.style.fontFamily = getComputedStyle(document.body).fontFamily;
  probe.innerHTML = descriptionHtml(`Deliverables · ${value}`);
  document.body.append(probe);
  const lines = Math.round(probe.getBoundingClientRect().height / 13);
  probe.remove();
  return lines > DESCRIPTION_MAX_LINES
    ? `Description uses ${lines} wrapped lines; the card allows ${DESCRIPTION_MAX_LINES}. Shorten it to keep both offers and prices inside the page.`
    : null;
}

export function descriptionLimitError(value: string): string | null {
  value = descriptionPlainText(value);
  if (value.length > DESCRIPTION_MAX_CHARACTERS) return `Use up to ${DESCRIPTION_MAX_CHARACTERS} characters; wrapped text must also fit the card.`;
  if (value.split(/\r\n|\r|\n/).length > DESCRIPTION_MAX_LINES) return `Use up to ${DESCRIPTION_MAX_LINES} lines; wrapped text must also fit the card.`;
  return null;
}
