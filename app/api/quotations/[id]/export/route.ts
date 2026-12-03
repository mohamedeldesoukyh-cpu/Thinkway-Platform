import { buildCreatorListCostExcel } from "@/features/quotations/export/quotation-creator-list-cost-excel";
import {quotationDownloadName,downloadDisposition} from '@/lib/documents/download-filename';
import { parseProposalOptions } from "@/features/quotations/export/proposal-options";
import { quotationListPdfOptions } from "@/features/quotations/export/quotation-creator-list";
import { renderRateCardPdf } from "@/features/rate-cards/report-pdf";
import { loadCreatorListClientIdentity } from "@/features/discovery/shortlists/export/creator-list-client-logo";
import { isQuotationListTemplate } from "@/features/quotations/export/quotation-template";
import { NextResponse } from "next/server";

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
import { buildQuotationExcel } from "@/features/quotations/export/quotation-excel";
import { buildQuotationHtml } from "@/features/quotations/export/quotation-html";
import { QUOTATION_PDF_OPTIONS } from "@/features/quotations/export/quotation-pdf";
import {
  isCreatorDeckTemplate,
  resolveQuotationTemplate,
} from "@/features/quotations/export/quotation-template";
import { resolveThinkwayReportLogoSrcsForExport } from "@/lib/reports/document/thinkway-report-logo-embed";
import { getQuotationDetail } from "@/features/quotations/queries";
import { QUOTATION_PERMISSIONS } from "@/features/quotations/constants";
import { resolveQuotationDisplayRates } from "@/lib/commercial/quotation-fx-server";
import { pdfUnavailableMessage, renderHtmlToPdf } from "@/lib/io/vendor-io-pdf";
import { getClientIp, requireApiPermission } from "@/lib/auth/api-auth";
import { logAuditEvent } from "@/lib/audit/log-audit-event";
import { EMBEDDABLE_DOCUMENT_FRAME_HEADERS } from "@/lib/security/embeddable-document-headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { parsePlatformsQueryParam } from "@/features/discovery/document-preview/document-export-selection";

/** Showcase embed + Chromium PDF/PPTX can exceed 60s with many publication shots. */
export const maxDuration = 300;
export const dynamic = "force-dynamic";

const EXPORT_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
} as const;

function withExportCacheHeaders(
  headers: Record<string, string>,
  options?: { embeddable?: boolean }
): Record<string, string> {
  return {
    ...headers,
    ...EXPORT_CACHE_HEADERS,
    ...(options?.embeddable ? EMBEDDABLE_DOCUMENT_FRAME_HEADERS : {}),
  };
}

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const excludedPages = (searchParams.get("excludePages") ?? "").split(",").map(Number).filter(n => Number.isSafeInteger(n) && n > 0);
  const format = searchParams.get("format") ?? "preview";
  const download = searchParams.get("download") === "1";
  const template = resolveQuotationTemplate(searchParams.get("template"));
  if (isQuotationListTemplate(template) && template !== "creator-list-cost" && format === "excel") return NextResponse.json({ error: "Use HTML, PDF or PowerPoint for creator-list reports." }, { status: 400 });
  const itemIds = searchParams.get("items")
    ? searchParams
        .get("items")!
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
    : undefined;
  const platforms = parsePlatformsQueryParam(searchParams.get("platforms"));

  const supabase = await createSupabaseServerClient();
  const auth = await requireApiPermission(supabase, QUOTATION_PERMISSIONS.read);
  if ("response" in auth) return auth.response;

  try {
    const detail = await getQuotationDetail(id);
    if (!detail) {
      return NextResponse.json({ error: "Quotation not found" }, { status: 404 });
    }

    void logAuditEvent(supabase, {
      userId: auth.userId,
      action: "export",
      entityType: "quotation",
      entityId: id,
      metadata: {
        format,
        download,
        template,
        itemCount: itemIds?.length ?? null,
        platformCount: platforms?.length ?? null,
      },
      ip: getClientIp(request),
    });

    const enriched = await enrichQuotationDetailForExport(supabase, detail);
    const publicationShotsByCreatorKey =
      isCreatorDeckTemplate(template) && format !== "excel"
        ? await loadQuotationCreatorPublicationShots(supabase, enriched.items)
        : undefined;
    const { rate: displayFxRateToEgp, directRates } = await resolveQuotationDisplayRates(supabase, enriched.currency || "EGP", enriched.issue_date);
    let doc = buildQuotationDocument(enriched, {
      audience: template === "creator-list-cost" ? "internal" : "client",
      template,
      itemIds,
      listView: searchParams.get("listView") === "1",
      proposalOptions: parseProposalOptions(searchParams.get("proposals")),
      platforms,
      publicationShotsByCreatorKey,
      displayFxRateToEgp, directRates,
    });
    if (format !== "excel" || template === "creator-list-cost") {
      if (isQuotationListTemplate(template)) {
        const identity = await loadCreatorListClientIdentity(supabase, enriched.client_id, template !== "client-list-by-name");
        doc.clientLogo = identity?.logo ?? null;
        doc.reportPartnerName = identity?.name || doc.clientName;
      }
      doc = await embedQuotationDocumentAvatars(doc);
      doc = await embedQuotationDocumentPublicationShots(doc);
    }
    const baseName = quotationDownloadName(doc.clientName, detail.name, doc.serial, detail.issue_date ?? new Intl.DateTimeFormat('en-CA', {timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));
    const disposition = download ? "attachment" : "inline";
    const siteOrigin = resolveQuotationExportSiteOrigin(
      request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
      request.headers.get("x-forwarded-proto")
    );

    if (format === "excel") {
      const buffer = template === "creator-list-cost" ? await buildCreatorListCostExcel(doc, enriched) : await buildQuotationExcel(enriched, { itemIds, platforms, displayFxRateToEgp, directRates, proposalOptions: parseProposalOptions(searchParams.get("proposals")) });
      return new NextResponse(buffer as unknown as BodyInit, {
        headers: withExportCacheHeaders({
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": downloadDisposition(baseName+".xlsx"),
        }),
      });
    }

    const logoSrcs = format === "pdf" ? resolveThinkwayReportLogoSrcsForExport() : undefined;
    const html = buildQuotationHtml(doc, { siteOrigin, logoSrcs, excludedPages });

    if (format === "word") {
      // Word opens HTML content saved as .doc with full fidelity (no extra deps).
      return new NextResponse(html, {
        headers: withExportCacheHeaders({
          "Content-Type": "application/msword",
          "Content-Disposition": downloadDisposition(baseName+".doc"),
        }),
      });
    }

    if (format === "pdf") {
      const pdfHtml = buildQuotationHtml(doc, { siteOrigin, logoSrcs, excludedPages, forPdf: true });
      const pdfResult = isQuotationListTemplate(template)
        ? await renderRateCardPdf(pdfHtml, quotationListPdfOptions(doc)).then(
            buffer => ({ ok: true as const, buffer }),
            error => {
              console.error("[quotation-export] PDF rendering failed:", error);
              return { ok: false as const, error: error instanceof Error ? error.message : String(error) };
            }
          )
        : await renderHtmlToPdf(pdfHtml, QUOTATION_PDF_OPTIONS);
      if (!pdfResult.ok) {
        const doesNotFit = pdfResult.error.startsWith("Description does not fit the creator card:");
        return NextResponse.json(
          { error: doesNotFit ? pdfResult.error : pdfUnavailableMessage(pdfResult.error) },
          { status: doesNotFit ? 422 : 503 }
        );
      }
      return new NextResponse(pdfResult.buffer as unknown as BodyInit, {
        headers: withExportCacheHeaders({
          "Content-Type": "application/pdf",
          "Content-Disposition": downloadDisposition(baseName+".pdf",disposition),
        }),
      });
    }

    if (format === "pptx") {
      const { buildQuotationPptxBuffer } = await import(
        "@/features/quotations/export/quotation-pptx"
      );
      try {
        const buffer = await buildQuotationPptxBuffer(doc, { siteOrigin, logoSrcs, excludedPages });
        return new NextResponse(buffer as unknown as BodyInit, {
          headers: withExportCacheHeaders({
            "Content-Type":
              "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "Content-Disposition": downloadDisposition(baseName+".pptx",disposition),
          }),
        });
      } catch (error) {
        const detail = error instanceof Error ? error.message : "PPTX generation failed";
        return NextResponse.json(
          { error: pdfUnavailableMessage(detail) },
          { status: 503 }
        );
      }
    }

    // Inline HTML only — SAMEORIGIN/frame-ancestors self for same-origin embeds.
    // File downloads (Word/PDF/Excel/PPTX) keep the platform DENY framing policy.
    const isInlineHtmlPreview =
      !download && (format === "preview" || format === "html" || format === "htm");
    return new NextResponse(html, {
      headers: withExportCacheHeaders(
        {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": downloadDisposition(baseName+".html",disposition),
        },
        { embeddable: isInlineHtmlPreview }
      ),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to export quotation";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
