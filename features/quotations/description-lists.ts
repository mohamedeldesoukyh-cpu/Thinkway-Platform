import { descriptionPlainText, descriptionSlice } from '@/lib/quotations/service-description-format';
import type { TextSelection } from './description-history';

/** Toggle a list on the selected lines, preserving inline styles and other lines. */
export function descriptionList(state: TextSelection, numbered: boolean): TextSelection {
  const markup = state.markup ?? state.value;
  const plain = descriptionPlainText(markup);
  const start = plain.lastIndexOf('\n', Math.max(0, state.start - 1)) + 1;
  const end = plain.indexOf('\n', Math.max(state.start, state.end - 1));
  const stop = end < 0 ? plain.length : end;
  const lines = plain.slice(start, stop).split('\n');
  const remove = lines.every(line => (numbered ? /^\d+\. / : /^• /).test(line));
  let offset = start;
  const replacement = lines.map((line, index) => {
    const existing = line.match(/^(?:\d+\. |• )/)?.[0].length ?? 0;
    const text = descriptionSlice(markup, offset + existing, offset + line.length);
    offset += line.length + 1;
    return `${remove ? '' : numbered ? `${index + 1}. ` : '• '}${text}`;
  }).join('\n');
  const next = descriptionSlice(markup, 0, start) + replacement + descriptionSlice(markup, stop, plain.length);
  return {markup: next, value: descriptionPlainText(next), start, end: start + descriptionPlainText(replacement).length};
}
