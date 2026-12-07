import { buildEditableHtmlPptx } from "@/lib/export/editable-html-pptx";
export { buildPptxFromPageImages, QUOTATION_A4_LANDSCAPE } from "@/lib/export/pptx-page-images";
/**
 * Quotation Showcase / Pitch PPTX — built from the same HTML pages as Preview + PDF.
 * Separate text, panels, pictures and backgrounds measured from Preview.
 */
import type { QuotationDocument } from "@/features/quotations/export/quotation-document";
import { buildQuotationHtml } from "@/features/quotations/export/quotation-html";
import { QUOTATION_PDF_OPTIONS } from "@/features/quotations/export/quotation-pdf";
import type { ThinkwayReportLogoSrcs } from "@/lib/reports/document/thinkway-report-logo";

export type BuildQuotationHtmlParityPptxOptions = {
  siteOrigin?: string;
  logoSrcs?: ThinkwayReportLogoSrcs;
  title?: string;
  excludedPages?: number[];
};

export type HtmlParityPptxResult =
  | { ok: true; buffer: Buffer; pageCount: number }
  | { ok: false; error: string };

/**
 * Showcase / Pitch / Showcase Lump Sum / Pitch Lump Sum PPTX —
 * Editable elements using the same measured layout as Preview and PDF.
 */
export async function buildQuotationHtmlParityPptxBuffer(
  doc: QuotationDocument,
  options?: BuildQuotationHtmlParityPptxOptions
): Promise<HtmlParityPptxResult> {
  const html = buildQuotationHtml(doc, {
    siteOrigin: options?.siteOrigin,
    logoSrcs: options?.logoSrcs,
    forPdf: true,
    excludedPages: options?.excludedPages,
  });
  const title =
    options?.title ?? `${doc.serial} — ${doc.name} — Quotation Showcase`;
  try {
    const buffer = await buildEditableHtmlPptx(html, title, {...QUOTATION_PDF_OPTIONS, deviceScaleFactor: 1.5});
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(buffer);
    const pageCount = Object.keys(zip.files).filter(path => /^ppt\/slides\/slide\d+\.xml$/.test(path)).length;
    return { ok: true, buffer, pageCount };
  } catch (error) {
    return {ok: false, error: error instanceof Error ? error.message : String(error)};
  }
}
