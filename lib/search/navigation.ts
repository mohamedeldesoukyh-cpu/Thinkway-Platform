import type { SidebarIconKey } from "@/components/layout/sidebar-suite-icons";

export type SearchItem = {
  href: string;
  label: string;
  description: string;
  category: string;
  icon: SidebarIconKey;
  keywords?: string;
};

export { CONTROL_CENTER } from "@/lib/discovery/control-center/navigation";

export function normalizeSearch(value: string) {
  return value.normalize("NFKD").toLowerCase()
    .replace(/\p{Mark}|ـ/gu, "").replace(/[أإآٱ]/g, "ا")
    .replace(/[ىي]/g, "ي").replace(/ة/g, "ه")
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, digit => String(digit.charCodeAt(0) & 15))
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function closeWord(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length > b.length) return closeWord(b, a);
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
    return a.slice(i + 1) === b.slice(i + 1) ||
      (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  }
  return true;
}

export function findNavigation(items: readonly SearchItem[], query: string, limit = 18) {
  const phrase = normalizeSearch(query);
  if (!phrase) return [];
  const words = phrase.split(" ");
  return items.flatMap(item => {
    const name = normalizeSearch(item.label);
    const terms = normalizeSearch([item.label, item.keywords, item.description].join(" ")).split(" ");
    const scores = words.map(word => {
      if (name.includes(word)) return 12;
      if (terms.some(term => term.startsWith(word))) return 8;
      if (terms.some(term => term.includes(word))) return 5;
      if (word.length >= 4 && terms.some(term => closeWord(term, word))) return 3;
      return 0;
    });
    if (scores.includes(0)) return [];
    const boost = name === phrase ? 100 : name.startsWith(phrase) ? 50 : name.includes(phrase) ? 25 : 0;
    return [{ item, score: boost + scores.reduce<number>((total, value) => total + value, 0) }];
  }).sort((a, b) => b.score - a.score).slice(0, limit).map(({ item }) => item);
}

export const SEARCH_UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

export function recordSearchTerm(raw: string) {
  return raw.normalize("NFKC")
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, digit => String(digit.charCodeAt(0) & 15))
    .replace(/[%\\*]/g, " ").trim().replace(/\s+/g, " ").slice(0, 80);
}
