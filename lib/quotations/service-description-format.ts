export const DESCRIPTION_FONTS = { default: 'inherit', arial: 'Arial', georgia: 'Georgia', times: 'Times New Roman' } as const;
export type DescriptionFont = keyof typeof DESCRIPTION_FONTS;
export type DescriptionRun = { text: string; bold: boolean; italic: boolean; underline: boolean; font?: DescriptionFont; color?: string };
function safeColor(value: string): string | undefined {
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
  const rgb = value.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);
  if (!rgb || rgb.slice(1).some(n => Number(n) > 255)) return undefined;
  return '#' + rgb.slice(1).map(n => Number(n).toString(16).padStart(2, '0')).join('');
}
const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Only allowlisted formatting is interpreted; arbitrary HTML remains text. */
export function descriptionRuns(value: string): DescriptionRun[] {
  const depth = { b: 0, i: 0, u: 0 };
  const runs: DescriptionRun[] = [];
  const fonts: DescriptionFont[] = [];
  const colors: string[] = [];
  for (const part of value.split(/(\[\/?[biu]\]|\[font=(?:default|arial|georgia|times)\]|\[\/font\]|\[color=#[0-9a-fA-F]{6}\]|\[\/color\])/g)) {
    if (part === '[/font]') { fonts.pop(); continue; }
    if (part === '[/color]') { colors.pop(); continue; }
    if (/^\[font=(default|arial|georgia|times)\]$/.test(part)) { fonts.push(part.slice(6,-1) as DescriptionFont); continue; }
    if (/^\[color=#[0-9a-fA-F]{6}\]$/.test(part)) { colors.push(part.slice(7,-1)); continue; }
    const marker = part.match(/^\[(\/?)([biu])\]$/);
    if (marker) {
      const key = marker[2] as keyof typeof depth;
      depth[key] = Math.max(0, depth[key] + (marker[1] ? -1 : 1));
    } else if (part) runs.push({ text: part, bold: depth.b > 0, italic: depth.i > 0, underline: depth.u > 0, ...(fonts.length ? { font: fonts[fonts.length-1] } : {}), ...(colors.length ? { color: colors[colors.length-1] } : {}) });
  }
  return runs;
}

export function descriptionPlainText(value: string): string {
  return descriptionRuns(value).map(run => run.text).join("");
}

/** Slice by visible characters without dropping active styles at a card boundary. */
export function descriptionSlice(value: string, start: number, end: number): string {
  let offset = 0;
  return descriptionRuns(value).map(run => {
    let text = run.text.slice(Math.max(0, start - offset), Math.max(0, end - offset));
    offset += run.text.length;
    if (!text) return "";
    if (run.bold) text = `[b]${text}[/b]`;
    if (run.italic) text = `[i]${text}[/i]`;
    if (run.underline) text = `[u]${text}[/u]`;
    if (run.font) text = `[font=${run.font}]${text}[/font]`;
    if (run.color) text = `[color=${run.color}]${text}[/color]`;
    return text;
  }).join("");
}

export function descriptionHtml(value: string): string {
  return descriptionRuns(value).map(run => {
    let html = escapeHtml(run.text).replace(/\n/g, "<br>");
    if (run.bold) html = `<strong>${html}</strong>`;
    if (run.italic) html = `<em>${html}</em>`;
    if (run.underline) html = `<u>${html}</u>`;
    const style = [run.font ? `font-family:${DESCRIPTION_FONTS[run.font]}` : '', run.color ? `color:${run.color}` : ''].filter(Boolean).join(';');
    if (style) html = `<span style="${style}">${html}</span>`;
    return html;
  }).join("");
}

/** Read only supported formatting from a contenteditable tree, including pasted content. */
export function descriptionFromDom(root: Node): string {
  const walk = (node: Node): string => {
    if (node.nodeType === 3) return node.textContent ?? "";
    if (node.nodeType !== 1 && node !== root) return "";
    const element = node as HTMLElement;
    const tag = element.tagName?.toLowerCase();
    if (tag === "br") return "\n";
    if (["script", "style"].includes(tag)) return "";
    let text = Array.from(node.childNodes).map(walk).join("");
    if (tag === "b" || tag === "strong" || element.style?.fontWeight === "bold" || Number(element.style?.fontWeight) >= 600) text = `[b]${text}[/b]`;
    if (tag === "i" || tag === "em" || element.style?.fontStyle === "italic") text = `[i]${text}[/i]`;
    if (tag === "u" || element.style?.textDecoration?.includes("underline")) text = `[u]${text}[/u]`;
    const face = (element.style?.fontFamily || element.getAttribute?.('face') || '').replace(/["']/g, '').trim().toLowerCase();
    const font = (Object.keys(DESCRIPTION_FONTS) as DescriptionFont[]).find(key => DESCRIPTION_FONTS[key].toLowerCase() === face);
    const color = safeColor(element.style?.color || element.getAttribute?.('color') || '');
    if (font) text = `[font=${font}]${text}[/font]`;
    if (color) text = `[color=${color}]${text}[/color]`;
    if (node !== root && (tag === "div" || tag === "p") && node.previousSibling) text = `\n${text}`;
    return text;
  };
  return walk(root).replace(/\u00a0/g, " ");
}
