/* ==========================================================================
   Selectors. Pure, no fetching.

   Search matches the title, the summary and the area name, with the same
   spacing normalisation the platform's creator search uses, so "p and l"
   finds "P&L report" and "poTracker" finds "PO tracker".
   ========================================================================== */
import type { ExportFormat, Report, ReportArea, SavedView } from './types';
import { AREA_LABEL, AREA_ORDER, FORMAT_LABEL } from './types';

export const normalise = (s: string): string =>
  s.toLowerCase().replace(/&/g, "and").replace(/[\s._&/-]+/g, '');

/** Why a row matched, so a result can say so when the reason is not the
 *  title. Searching "excel" should find everything that exports Excel. */
export type MatchReason = 'title' | 'summary' | 'area' | 'format' | null;

export function matchReason(report: Report, query: string): MatchReason {
  const n = normalise(query);
  if (!n) return null;
  if (normalise(report.title).includes(n)) return 'title';
  if (normalise(report.summary).includes(n)) return 'summary';
  if (normalise(AREA_LABEL[report.area]).includes(n)) return 'area';
  if (report.formats.some(f => normalise(FORMAT_LABEL[f]).includes(n))) {
    return 'format';
  }
  return null;
}

export function matches(report: Report, query: string): boolean {
  return !normalise(query) || matchReason(report, query) !== null;
}

/** Saved views join the same search. A view called "Q4 client margin" is
 *  invisible if only the report catalogue is searched, which is the gap
 *  the separate saved-reports block left. */
export function matchesView(
  view: SavedView, query: string, reports: Report[],
): boolean {
  const n = normalise(query);
  if (!n) return false;
  const parent = reports.find(r => r.id === view.reportId);
  return normalise(
    `${view.title} ${parent?.title ?? ''} ${view.currency} ${view.visibility}`,
  ).includes(n);
}

export interface Filters {
  query: string;
  area: ReportArea | 'all';
  favouritesOnly: boolean;
}

export const EMPTY_FILTERS: Filters = {
  query: '', area: 'all', favouritesOnly: false,
};

export function filterReports(reports: Report[], f: Filters): Report[] {
  return reports.filter(r =>
    (r.allowed !== false)
    && (f.area === 'all' || r.area === f.area)
    && (!f.favouritesOnly || !!r.favourite)
    && matches(r, f.query));
}

/** Counts for the area chips, computed against the OTHER active filters so
 *  a chip never promises results it cannot deliver. */
export function areaCounts(
  reports: Report[], f: Filters,
): Record<ReportArea | 'all', number> {
  const base = reports.filter(r =>
    (r.allowed !== false)
    && (!f.favouritesOnly || !!r.favourite)
    && matches(r, f.query));
  const out = { all: base.length } as Record<ReportArea | 'all', number>;
  for (const a of AREA_ORDER) out[a] = base.filter(r => r.area === a).length;
  return out;
}

export interface AreaGroup { area: ReportArea; reports: Report[] }

/** Grouped for display, in the platform's area order, skipping empties. */
export function groupByArea(reports: Report[]): AreaGroup[] {
  return AREA_ORDER
    .map(area => ({ area, reports: reports.filter(r => r.area === area) }))
    .filter(g => g.reports.length > 0);
}

export const favourites = (reports: Report[]): Report[] =>
  reports.filter(r => r.favourite && r.allowed !== false);

/** The header's own subtitle, derived rather than typed by hand — the
 *  current page says "Twelve reports across finance, commercial and cash"
 *  above eighteen reports in five areas. */
export function catalogueSummary(reports: Report[]): string {
  const visible = reports.filter(r => r.allowed !== false);
  const areas = AREA_ORDER.filter(a => visible.some(r => r.area === a));
  if (visible.length === 0) return 'No reports available';
  const names = areas.map(a => AREA_LABEL[a].toLowerCase());
  const list = names.length === 1
    ? names[0]
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${visible.length} report${visible.length === 1 ? '' : 's'} across ${list}`;
}

/** Every format offered anywhere in the visible catalogue, for the
 *  "Export all" affordance to describe itself honestly. */
export function availableFormats(reports: Report[]): ExportFormat[] {
  const seen = new Set<ExportFormat>();
  for (const r of reports) {
    if (r.allowed === false) continue;
    for (const f of r.formats) seen.add(f);
  }
  return (['html', 'pdf', 'excel', 'csv'] as ExportFormat[])
    .filter(f => seen.has(f));
}
