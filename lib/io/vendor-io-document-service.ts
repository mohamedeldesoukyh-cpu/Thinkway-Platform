import type { SupabaseClient } from "@supabase/supabase-js";

import { buildIoDocumentStoragePath } from "@/lib/io/io-document-storage";
import { loadVendorIoDocumentData } from "@/lib/io/vendor-io-document-data";
import { renderHtmlToPdf, INSERTION_ORDER_PDF_OPTIONS } from "@/lib/io/vendor-io-pdf";
import { renderVendorIoHtml } from "@/lib/io/vendor-io-template-render";

export const VENDOR_IO_DOCUMENTS_BUCKET = "vendor-io-documents";

export type VendorIoDocumentResult = {
  vendorIoId: string;
  documentNumber: string;
  html: string;
  htmlUrl: string | null;
  pdfUrl: string | null;
  generatedAt: string;
};

async function uploadDocument(
  supabase: SupabaseClient,
  vendorIoId: string,
  fileName: string,
  body: Buffer | string,
  contentType: string
): Promise<string> {
  const path = buildIoDocumentStoragePath(vendorIoId, fileName);
  const payload = typeof body === "string" ? Buffer.from(body, "utf8") : body;

  const { error } = await supabase.storage.from(VENDOR_IO_DOCUMENTS_BUCKET).upload(path, payload, {
    contentType,
    upsert: true,
    cacheControl: "3600",
  });

  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }

  return path;
}

export async function generateVendorIoDocument(
  supabase: SupabaseClient,
  vendorIoId: string,
  actorId?: string
): Promise<VendorIoDocumentResult> {
  const { data: signed, error: signatureError } = await supabase.from("vendor_io_signatures")
    .select("signed_html,signed_pdf_path,signed_at").eq("vendor_io_id",vendorIoId).maybeSingle();
  if (signatureError) throw new Error("Could not verify the signed IO document.");
  if (signed) {
    const { data: io } = await supabase.from("vendor_ios").select("document_number").eq("id",vendorIoId).single();
    return { vendorIoId, documentNumber: io?.document_number ?? vendorIoId, html: signed.signed_html,
      htmlUrl: null, pdfUrl: signed.signed_pdf_path, generatedAt: signed.signed_at };
  }
  // Issued agreements must retain the exact original document, including legacy
  // approvals without an electronic signature record. Never re-stamp them.
  const { data: existing, error: existingError } = await supabase.from("vendor_ios")
    .select("document_number,status,sent_at,delivered_at,approved_at,signing_document_html,terms_html,generated_html_url,generated_pdf_url,document_generated_at,created_at")
    .eq("id", vendorIoId).single();
  if (existingError || !existing) throw new Error("Could not verify the existing IO document.");
  if (existing.sent_at || existing.delivered_at || existing.approved_at || !["draft", "generated"].includes(existing.status)) {
    const snapshot = existing.signing_document_html || existing.terms_html;
    if (!snapshot) throw new Error("The original issued IO is unavailable. Please open its saved attachment.");
    return { vendorIoId, documentNumber: existing.document_number ?? vendorIoId,
      html: snapshot, htmlUrl: existing.generated_html_url, pdfUrl: existing.generated_pdf_url,
      generatedAt: existing.document_generated_at ?? existing.created_at };
  }
  const data = await loadVendorIoDocumentData(supabase, vendorIoId);
  const html = renderVendorIoHtml(data);
  const generatedAt = new Date().toISOString();

  let htmlUrl: string | null = null;
  let pdfUrl: string | null = null;

  try {
    htmlUrl = await uploadDocument(supabase, vendorIoId, "document.html", html, "text/html; charset=utf-8");
  } catch (error) {
    console.warn("[vendor-io-document] HTML storage failed", error);
  }

  const pdfResult = await renderHtmlToPdf(html, INSERTION_ORDER_PDF_OPTIONS);
  if (pdfResult.ok) {
    try {
      pdfUrl = await uploadDocument(
        supabase,
        vendorIoId,
        "document.pdf",
        pdfResult.buffer,
        "application/pdf"
      );
    } catch (error) {
      console.warn("[vendor-io-document] PDF storage failed", error);
    }
  }

  const { error: updateError } = await supabase
    .from("vendor_ios")
    .update({
      terms_html: html,
      generated_html_url: htmlUrl,
      generated_pdf_url: pdfUrl,
      document_generated_at: generatedAt,
      status: "generated",
      updated_by: actorId ?? null,
    } as never)
    .eq("id", vendorIoId);

  if (updateError) {
    throw new Error(updateError.message);
  }

  return {
    vendorIoId,
    documentNumber: data.documentNumber,
    html,
    htmlUrl,
    pdfUrl,
    generatedAt,
  };
}
