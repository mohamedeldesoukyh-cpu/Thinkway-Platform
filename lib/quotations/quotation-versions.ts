/** A version is a separate snapshot, but belongs to one register entry. */
export type QuotationVersionRecord = {
  id: string;
  serial_number?: string | null;
  parent_quotation_id?: string | null;
  version_number?: number | null;
  version?: string | null;
  created_at?: string | null;
};

export function quotationVersionNumber(row: QuotationVersionRecord): number {
  return row.version_number || Number(row.serial_number?.match(/-V(\d+)$/i)?.[1]) ||
    Number(row.version?.match(/^v(\d+)/i)?.[1]) || 1;
}

export function groupQuotationVersions<T extends QuotationVersionRecord>(rows: T[]): T[][] {
  const parents = new Map(rows.map(row => [row.id, row.id]));
  function root(id: string): string {
    const parent = parents.get(id);
    if (!parent || parent === id) return id;
    const resolved = root(parent);
    parents.set(id, resolved);
    return resolved;
  }
  function join(a: string, b: string) { parents.set(root(a), root(b)); }
  const serials = new Map<string, string>();
  for (const row of rows) {
    if (row.parent_quotation_id) join(row.id, row.parent_quotation_id);
    // Exact base equality avoids mixing QT-...-10 with QT-...-100.
    const base = row.serial_number?.trim().replace(/-V\d+$/i, '').toUpperCase();
    if (base) {
      const sibling = serials.get(base);
      if (sibling) join(row.id, sibling);
      else serials.set(base, row.id);
    }
  }
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = root(row.id);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].map(group => group.sort((a, b) =>
    quotationVersionNumber(b) - quotationVersionNumber(a) ||
    (b.created_at ?? '').localeCompare(a.created_at ?? '') || b.id.localeCompare(a.id)));
}

export function latestQuotationVersions<T extends QuotationVersionRecord>(rows: T[]): T[] {
  return groupQuotationVersions(rows).map(group => group[0]);
}
