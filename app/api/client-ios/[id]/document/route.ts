import { formatDocumentNumberForDisplay } from "@/lib/documents/format-document-number";
import { NextResponse } from "next/server";
import { SAVED_DOCUMENT_FRAME_HEADERS } from "@/lib/security/embeddable-document-headers";

import { createPdfDocumentResponse } from "@/lib/documents/pdf-response";
import { resolveClientIoDocumentLayout } from "@/lib/io/client-io-document-layout";
import { CLIENT_IO_DOCUMENTS_BUCKET } from "@/lib/io/client-io-document-service";
import { createIoDocumentSignedUrl, downloadIoDocumentBuffer } from "@/lib/io/io-document-storage";
import { renderLiveClientIoHtml } from "@/lib/io/render-live-client-io-html";
import { applyClientIoPrintLayout, isClassicClientIoHtml } from "@/lib/io/client-io-print-layout";
import {
  INSERTION_ORDER_PDF_OPTIONS,
  pdfUnavailableMessage,
  renderHtmlToPdf,
} from "@/lib/io/vendor-io-pdf";
import { requireApiPermission } from "@/lib/auth/api-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") ?? "html";
  const layout = resolveClientIoDocumentLayout(searchParams.get("layout"));
  const download = searchParams.get("download") === "1";

  const supabase = await createSupabaseServerClient();
  const auth = await requireApiPermission(supabase, "client_ios.read");
  if ("response" in auth) return auth.response;

  try {
    const { data: clientIo } = await supabase
      .from("client_ios")
      .select("generated_html_url, generated_pdf_url, document_number, terms_html")
      .eq("id", id)
      .maybeSingle();

    if (!clientIo) {
      return NextResponse.json({ error: "Client IO not found" }, { status: 404 });
    }

    const typed = clientIo as {
      generated_pdf_url: string | null;
      generated_html_url: string | null;
      document_number: string | null;
      terms_html: string | null;
    };

    const disposition = download ? "attachment" : "inline";
    const baseName = typed.document_number ? formatDocumentNumberForDisplay(typed.document_number) : id;

    if (searchParams.get("saved") === "1") {
      // Historical views must never fall back to current campaign values.
      if (format === "html" && typed.terms_html) {
        return new NextResponse(typed.terms_html, { headers: {
          ...SAVED_DOCUMENT_FRAME_HEADERS,
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `${disposition}; filename="${baseName}.html"`,
          "Cache-Control": "private, no-store",
        } });
      }
      const path = format === "pdf" ? typed.generated_pdf_url : typed.generated_html_url;
      if (path && (download || format === "html")) {
        const buffer = await downloadIoDocumentBuffer(supabase, CLIENT_IO_DOCUMENTS_BUCKET, path);
        if (buffer) {
          if (format === "pdf") return createPdfDocumentResponse(buffer, baseName, true);
          return new NextResponse(buffer.toString("utf8"), { headers: {
            ...SAVED_DOCUMENT_FRAME_HEADERS,
            "Content-Type": "text/html; charset=utf-8",
            "Content-Disposition": `${disposition}; filename="${baseName}.html"`,
          } });
        }
      }
      if (path) {
        const url = await createIoDocumentSignedUrl(supabase, CLIENT_IO_DOCUMENTS_BUCKET, path);
        if (url) return NextResponse.redirect(url);
      }
      if (format === "pdf" && typed.terms_html) {
        const result = await renderHtmlToPdf(typed.terms_html, INSERTION_ORDER_PDF_OPTIONS);
        if (!result.ok) return NextResponse.json({ error: pdfUnavailableMessage(result.error) }, { status: 503 });
        return createPdfDocumentResponse(result.buffer, baseName, download);
      }
      return NextResponse.json({ error: "No saved document exists for this version." }, { status: 404 });
    }

    if (format === "pdf") {
      // Reflow the saved classic document with the corrected print gutter.
      // In particular, never replace an issued inline document's values with live data.
      if (!download && layout === "detailed" && isClassicClientIoHtml(typed.terms_html)) {
        const result = await renderHtmlToPdf(applyClientIoPrintLayout(typed.terms_html), INSERTION_ORDER_PDF_OPTIONS);
        if (!result.ok) return NextResponse.json({ error: pdfUnavailableMessage(result.error) }, { status: 503 });
        return createPdfDocumentResponse(result.buffer, baseName, false);
      }
      // Inline view may use the stored generated PDF for speed.
      // Download always re-renders from live HTML so PDF matches Preview.
      if (typed.generated_pdf_url && !download && layout === "detailed") {
        const signedUrl = await createIoDocumentSignedUrl(
          supabase,
          CLIENT_IO_DOCUMENTS_BUCKET,
          typed.generated_pdf_url
        );
        if (signedUrl) {
          return NextResponse.redirect(signedUrl);
        }
      }

      const html = await renderLiveClientIoHtml(supabase, id, layout, auth.userId);
      const pdfResult = await renderHtmlToPdf(html, INSERTION_ORDER_PDF_OPTIONS);
      if (!pdfResult.ok) {
        return NextResponse.json(
          { error: pdfUnavailableMessage(pdfResult.error) },
          { status: 503 }
        );
      }

      return createPdfDocumentResponse(pdfResult.buffer, baseName, download);
    }

    if (format === "html") {
      const html = await renderLiveClientIoHtml(supabase, id, layout, auth.userId);
      const fileName = `${baseName}.html`;

      return new NextResponse(html, {
        headers: {
          ...SAVED_DOCUMENT_FRAME_HEADERS,
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `${disposition}; filename="${fileName}"`,
        },
      });
    }

    return NextResponse.json({ error: "Unsupported format" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load Client IO document";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
