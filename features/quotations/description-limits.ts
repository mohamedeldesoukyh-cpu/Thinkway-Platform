import { descriptionPlainText } from "@/lib/quotations/service-description-format";
// Long scopes use a single offer per creator card in the fixed-page report.
export const DESCRIPTION_MAX_CHARACTERS = 400;
export const DESCRIPTION_MAX_LINES = 6;

export function descriptionLimitError(value: string): string | null {
  value = descriptionPlainText(value);
  if (value.length > DESCRIPTION_MAX_CHARACTERS) return `Use up to ${DESCRIPTION_MAX_CHARACTERS} characters so the description fits the preview card.`;
  if (value.split(/\r\n|\r|\n/).length > DESCRIPTION_MAX_LINES) return `Use up to ${DESCRIPTION_MAX_LINES} lines so the description fits the preview card.`;
  return null;
}
