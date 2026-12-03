export type DescriptionRun = { text: string; bold: boolean; italic: boolean; underline: boolean };
const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Only three inline formatting markers are interpreted; arbitrary HTML remains text. */
export function descriptionRuns(value: string): DescriptionRun[] {
  const depth = { b: 0, i: 0, u: 0 };
  const runs: DescriptionRun[] = [];
  for (const part of value.split(/(\[\/?[biu]\])/g)) {
    const marker = part.match(/^\[(\/?)([biu])\]$/);
    if (marker) {
      const key = marker[2] as keyof typeof depth;
      depth[key] = Math.max(0, depth[key] + (marker[1] ? -1 : 1));
    } else if (part) runs.push({ text: part, bold: depth.b > 0, italic: depth.i > 0, underline: depth.u > 0 });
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
    return text;
  }).join("");
}

export function descriptionHtml(value: string): string {
  return descriptionRuns(value).map(run => {
    let html = escapeHtml(run.text).replace(/\n/g, "<br>");
    if (run.bold) html = `<strong>${html}</strong>`;
    if (run.italic) html = `<em>${html}</em>`;
    if (run.underline) html = `<u>${html}</u>`;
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
    if (node !== root && (tag === "div" || tag === "p") && node.previousSibling) text = `\n${text}`;
    return text;
  };
  return walk(root).replace(/\u00a0/g, " ");
}
