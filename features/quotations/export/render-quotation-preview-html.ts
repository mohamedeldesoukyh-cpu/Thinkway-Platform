import { loadCreatorListClientIdentity } from "@/features/discovery/shortlists/export/creator-list-client-logo";
import { isQuotationListTemplate } from "@/features/quotations/export/quotation-template";
import type { SupabaseClient } from "@supabase/supabase-js";

import { buildQuotationDocument } from "@/features/quotations/export/quotation-document";
import {
  embedQuotationDocumentAvatars,
  enrichQuotationDetailForExport,
  resolveQuotationExportSiteOrigin,
} from "@/features/quotations/export/quotation-export-avatars";
import {
  embedQuotationDocumentPublicationShots,
  loadQuotationCreatorPublicationShots,
} from "@/features/quotations/export/quotation-export-publications";
import { buildQuotationHtml } from "@/features/quotations/export/quotation-html";
import {
  isCreatorDeckTemplate,
  resolveQuotationTemplate,
  type QuotationTemplateVariant,
} from "@/features/quotations/export/quotation-template";
import { getQuotationDetail } from "@/features/quotations/queries";
import { resolveQuotationDisplayRates } from "@/lib/commercial/quotation-fx-server";
import type { Database } from "@/types/database";

type AppSupabase = SupabaseClient<Database>;

/**
 * Server-side HTML for the quotation preview page (`srcDoc`).
 * Avoids navigating an iframe to `/api/.../export`, which is blocked by
 * Production `X-Frame-Options: DENY` / `frame-ancestors 'none'`.
 */
export async function renderQuotationPreviewHtml(
  supabase: AppSupabase,
  quotationId: string,
  options?: {
    detail?: import("../types").QuotationDetail;
    template?: QuotationTemplateVariant | string | null;
    proposalOptions?: import("./proposal-options").ProposalOption[];
    itemIds?: string[];
    listView?: boolean;
    platforms?: string[] | null;
    siteOrigin?: string;
  }
): Promise<{
  html: string;
  serial: string;
  template: QuotationTemplateVariant;
  creatorCount: number;
}> {
  const template = resolveQuotationTemplate(options?.template ?? null);
  const detail = options?.detail?.id === quotationId ? options.detail : await getQuotationDetail(quotationId);
  if (!detail) {
    throw new Error("Quotation not found");
  }

  const enriched = await enrichQuotationDetailForExport(supabase, detail);
  const publicationShotsByCreatorKey = isCreatorDeckTemplate(template)
    ? await loadQuotationCreatorPublicationShots(supabase, enriched.items)
    : undefined;
  const { rate: displayFxRateToEgp, directRates } = await resolveQuotationDisplayRates(supabase, enriched.currency || "EGP", enriched.issue_date);
  let doc = buildQuotationDocument(enriched, {
      audience: template === "creator-list-cost" ? "internal" : "client",
    template,
    itemIds: options?.itemIds,
    proposalOptions: options?.proposalOptions,
    listView: options?.listView,
    platforms: options?.platforms,
    publicationShotsByCreatorKey,
    displayFxRateToEgp, directRates,
  });
  if (isQuotationListTemplate(template)) {
    const identity = await loadCreatorListClientIdentity(supabase, enriched.client_id, template !== "client-list-by-name");
    doc.clientLogo = identity?.logo ?? null;
    doc.reportPartnerName = identity?.name || doc.clientName;
  }
  const siteOrigin = options?.siteOrigin?.trim() || resolveQuotationExportSiteOrigin(undefined, undefined);
  if (isQuotationListTemplate(template)) {
    // Render the report immediately; portraits resolve independently through the
    // existing same-origin image proxy. Offline exports still embed all images.
    doc = { ...doc, creatorGroups: doc.creatorGroups.map(group => ({
      ...group,
      avatarUrl: group.avatarProxyUrl ? new URL(group.avatarProxyUrl, siteOrigin).toString() : group.avatarUrl,
    })) };
  } else {
    doc = await embedQuotationDocumentAvatars(doc);
  }
  doc = await embedQuotationDocumentPublicationShots(doc);

  const html = buildQuotationHtml(doc, { siteOrigin });

  return {
    html,
    serial: doc.serial,
    template,
    creatorCount: doc.summary.creatorCount,
  };
}
