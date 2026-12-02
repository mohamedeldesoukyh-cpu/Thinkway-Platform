"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { BuiltinReportSettings } from "@/lib/reports/builtin-report-settings";
import type { SavedCustomReport } from "@/lib/reports/custom/saved-custom-reports";
import { useReportsHubPreferences } from "@/hooks/use-reports-hub-preferences";
import { isReportHubLinkId } from "@/lib/reports/report-hub-links";
import { ReportsIndex } from "../v2/ReportsIndex";
import { buildReportDirectory, buildSavedViews } from "../v2/catalogue";

export function ReportsHubView({ settings = [], hiddenIds = [], savedReports = [], savedViewsError, navigation }: {
  settings?: BuiltinReportSettings[];
  hiddenIds?: string[];
  savedReports?: SavedCustomReport[];
  savedViewsError?: string;
  navigation?: ReactNode;
}) {
  const { order, favoriteSet, toggleFavorite, hydrated, viewMode, setViewMode } = useReportsHubPreferences();
  const router = useRouter();
  const reports = buildReportDirectory(settings, hiddenIds, order, favoriteSet);
  return <ReportsIndex reports={reports} savedViews={buildSavedViews(savedReports, hiddenIds)}
    savedViewsError={savedViewsError} navigation={navigation} status={hydrated ? "ok" : "loading"}
    favouritesOnly={viewMode === "favorites"} onFavouritesOnly={next => setViewMode(next ? "favorites" : "all")}
    settingsHref="/reports/settings" allSavedHref="/reports/settings" onRetry={() => router.refresh()}
    onToggleFavourite={id => { if (isReportHubLinkId(id)) toggleFavorite(id); }} />;
}
