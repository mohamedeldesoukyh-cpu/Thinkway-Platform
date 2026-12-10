import { parseQuotationProfileLinks } from "./quotation-profile-links";

/** Keep ordinary text paste intact; recover URLs hidden behind spreadsheet labels. */
export function recoverQuotationClipboardLinks(plain: string, hrefs: string[], uriList: string): string | null {
  const plainProfiles = parseQuotationProfileLinks(plain).profiles;
  const richProfiles = parseQuotationProfileLinks([
    ...hrefs.filter(href => /^https?:\/\//i.test(href)),
    ...uriList.split(/\r?\n/).filter(line => !line.trim().startsWith("#")),
  ].join("\n")).profiles;
  const known = new Set(plainProfiles.map(profile => profile.normalized_profile_url));
  const extra = richProfiles.filter(profile => !known.has(profile.normalized_profile_url));
  if (!extra.length) return null;
  return [...plainProfiles, ...extra].map(profile => profile.normalized_profile_url).join("\n");
}

export function insertQuotationClipboardLinks(raw: string, start: number, end: number, links: string) {
  const before = raw.slice(0, start);
  const after = raw.slice(end);
  const insertion = `${before && !/\s$/.test(before) ? "\n" : ""}${links}${after && !/^\s/.test(after) ? "\n" : ""}`;
  return { value: before + insertion + after, caret: before.length + insertion.length };
}
