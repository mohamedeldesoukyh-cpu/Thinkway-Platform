import { descriptionHtml, descriptionPlainText } from "@/lib/quotations/service-description-format";
// Reserve space for both offer prices and platform metrics in the original card.
export const DESCRIPTION_MAX_CHARACTERS = 400;
export const DESCRIPTION_MAX_LINES = 6;

/** Measure wrapping, not just newline characters, using the report's text width. */
export function descriptionCardLimitError(value: string, horizontal = false): string | null {
  const basic = descriptionLimitError(value);
  if (basic || typeof document === 'undefined') return basic;
  const probe = document.createElement('div');
  const lineHeight = horizontal ? 23.25 : 13;
  probe.style.cssText = `position:fixed;left:-10000px;top:0;visibility:hidden;width:${horizontal ? 880 : 178}px;padding:0;border:0;font-size:${horizontal ? 15 : 10}px;font-weight:${horizontal ? 400 : 600};line-height:${lineHeight}px;white-space:pre-wrap;overflow-wrap:anywhere;box-sizing:content-box;`;
  probe.style.fontFamily = getComputedStyle(document.body).fontFamily;
  probe.innerHTML = descriptionHtml(horizontal ? value : `Deliverables · ${value}`);
  document.body.append(probe);
  const lines = Math.round(probe.getBoundingClientRect().height / lineHeight);
  probe.remove();
  return lines > DESCRIPTION_MAX_LINES
    ? `Description uses ${lines} wrapped lines; the ${horizontal ? 'horizontal description panel' : 'card'} allows ${DESCRIPTION_MAX_LINES}. Shorten it to keep both offers and prices inside the page.`
    : null;
}

export function descriptionLimitError(value: string): string | null {
  value = descriptionPlainText(value);
  if (value.length > DESCRIPTION_MAX_CHARACTERS) return `Use up to ${DESCRIPTION_MAX_CHARACTERS} characters; wrapped text must also fit the card.`;
  if (value.split(/\r\n|\r|\n/).length > DESCRIPTION_MAX_LINES) return `Use up to ${DESCRIPTION_MAX_LINES} lines; wrapped text must also fit the card.`;
  return null;
}
