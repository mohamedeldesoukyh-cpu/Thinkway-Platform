import type { BuiltinReportSettings } from "@/lib/reports/builtin-report-settings";
import { savedCustomReportUrl, type SavedCustomReport } from "@/lib/reports/custom/saved-custom-reports";
import { REPORT_HUB_LINKS_BY_ID, REPORT_HUB_LINK_IDS, REPORT_HUB_SUITE_GROUP, type ReportHubLinkId } from "@/lib/reports/report-hub-links";
import type { ExportFormat, Report, ReportArea, SavedView } from "./types";

// These reports expose ReportExportActions or the custom builder's document exports.
// Directory exports open the report first so required selections and filters are retained.
const documentReports = new Set<ReportHubLinkId>([
  "custom", "overview", "pnl", "vr", "client-profitability", "revenue-by-function",
  "spending-by-category", "top-clients", "top-influencers", "statements", "unsettled",
]);
export function buildReportDirectory(
  settings: BuiltinReportSettings[], hiddenIds: string[],
  order: readonly ReportHubLinkId[] = REPORT_HUB_LINK_IDS, favourites: ReadonlySet<string> = new Set(),
): Report[] {
  return order.filter(id => !hiddenIds.includes(id)).map(id => {
    const base = REPORT_HUB_LINKS_BY_ID[id];
    const config = settings.find(s => s.id === id);
    const params = new URLSearchParams();
    if (config) params.set("currency", config.currency);
    return {
      id, title: config?.name ?? base.title, summary: config?.description ?? base.description,
      href: base.href + (params.size ? `?${params}` : ""),
      area: REPORT_HUB_SUITE_GROUP[id].toLowerCase() as ReportArea,
      formats: id === "spending-by-category" ? ["html", "pdf", "excel", "csv"] as ExportFormat[] : documentReports.has(id) ? ["html", "pdf", "excel"] as ExportFormat[] : [],
      favourite: favourites.has(id),
    };
  });
}
export function buildSavedViews(reports: SavedCustomReport[], hiddenIds: string[]): SavedView[] {
  if (hiddenIds.includes("custom")) return [];
  return reports.map(r => ({
    id: r.id, title: r.name, reportId: "custom", columns: r.columns.length + Number(r.includeVat),
    currency: r.currency, visibility: r.visibility && r.visibility !== "private" ? "shared" : "private",
    favourite: r.favorite, href: savedCustomReportUrl(r), settingsHref: "/reports/settings",
  }));
}
