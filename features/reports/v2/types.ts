import type { ReactNode } from "react";

export type ReportArea =
  | 'finance' | 'commercial' | 'talent' | 'cash' | 'planning';

export const AREA_ORDER: ReportArea[] =
  ['finance', 'commercial', 'cash', 'talent', 'planning'];

export const AREA_LABEL: Record<ReportArea, string> = {
  finance: 'Finance',
  commercial: 'Commercial',
  talent: 'Talent',
  cash: 'Cash',
  planning: 'Planning',
};


export type ExportFormat = 'html' | 'pdf' | 'excel' | 'csv';

export const FORMAT_LABEL: Record<ExportFormat, string> = {
  html: 'HTML', pdf: 'PDF', excel: 'Excel', csv: 'CSV',
};

export interface Report {
  id: string;
  title: string;
  
  summary: string;
  area: ReportArea;
  href: string;
  formats: ExportFormat[];
  
  favourite?: boolean;
  
  allowed?: boolean;
  
  lastOpened?: string | null;
}


export interface SavedView {
  id: string;
  title: string;
  
  reportId: string;
  favourite?: boolean;
  columns: number;
  currency: string;
  visibility: 'private' | 'shared';
  href: string;
  
  settingsHref: string;
}

export type LoadStatus = 'ok' | 'loading' | 'error' | 'forbidden';

export interface ReportsIndexProps {
  reports: Report[];
  savedViews: SavedView[];
  status: LoadStatus;
  favouritesOnly?: boolean;
  onFavouritesOnly?: (next: boolean) => void;
  savedViewsError?: string;
  navigation?: ReactNode;
  onRetry?: () => void;
  
  onToggleFavourite?: (id: string, next: boolean) => void;
  
  
  allSavedHref?: string;
  settingsHref?: string;
}
