import { downloadIoDocumentBuffer } from "@/lib/io/io-document-storage";
import { loadApprovedClientIoHtml } from "@/lib/io/load-saved-client-io-html";
import { loadCommercialIo } from "@/features/client-workspace/load-commercial-io";
import { NextResponse } from "next/server";
import { resolveCommercialDocuments } from "@/features/client-workspace/commercial-documents";
import { canViewWorkspaceIo, isCurrentWorkspaceIo } from "@/features/client-workspace/client-io-document-policy";

import { applyClientIoPrintLayout } from "@/lib/io/client-io-print-layout";
import { renderLiveClientIoHtml } from "@/lib/io/render-live-client-io-html";
import { renderHtmlToPdf, INSERTION_ORDER_PDF_OPTIONS } from "@/lib/io/vendor-io-pdf";


export const dynamic = "force-dynamic";
export const maxDuration = 120;
const privateHeaders = {"Cache-Control":"private, no-store", "Referrer-Policy":"no-referrer"};
async function load(request: Request) {
  const query = new URL(request.url).searchParams;
  const access = await resolveCommercialDocuments(query.get("sign")?.trim() || "");
  return {...access,query,...await loadCommercialIo(access.db,access.campaignId)};
}
export async function GET(request:Request) {
  try {
    const {db,campaignId,query,io,approvalToken}=await load(request);
    if(query.get("format")==="status") return NextResponse.json({io:io ? {id:io.id,number:io.document_number,status:io.status,
      approved:io.status==="approved",canApprove:Boolean(approvalToken),available:canViewWorkspaceIo(io)}:null,
      message:campaignId ? "Client IO is being prepared." : "Available once the campaign moves to Assignments."},{headers:privateHeaders});
    if(!io) return NextResponse.json({error:"Client IO is not available yet."},{status:404,headers:privateHeaders});
    if(!isCurrentWorkspaceIo(io,query.get("ioId"))) return NextResponse.json({error:"The Client IO has changed. Return to the workspace and reload it."},{status:409,headers:privateHeaders});
    if(!canViewWorkspaceIo(io)) return NextResponse.json({error:"This Client IO is no longer available. Please contact Thinkway."},{status:409,headers:privateHeaders});
    // Current preview matches the campaign Client IO tab. The default issued
    // document path remains unchanged and available separately; no records are written.
    const currentPreview=query.get("source")==="current";
    let html=currentPreview || ["draft","generated"].includes(io.status)
      ? await renderLiveClientIoHtml(db,io.id) : io.terms_html;
    if(!html) return NextResponse.json({error:"The saved Client IO is unavailable. Please contact Thinkway."},{status:409,headers:privateHeaders});
    if(io.status==="approved" && !currentPreview) {
      if(!io.approved_at) throw new Error("Approval date unavailable");
      html=await loadApprovedClientIoHtml(db,io.id);
    }
    if(io.status==="approved" && currentPreview) {
      // This is the campaign renderer, not a newly approved legal snapshot.
      // Show the record status without stamping changed live values as approved.
      const status = '<aside data-io-record-status="approved" style="max-width:1100px;margin:16px auto;padding:12px 18px;border:1px solid #a7f3d0;border-radius:8px;background:#ecfdf5;color:#065f46;font:14px/1.5 Arial,sans-serif"><strong>IO status: Approved</strong><br>Current document view. The recorded approval applies to the issued version.</aside>';
      html=/<body\b[^>]*>/i.test(html) ? html.replace(/<body\b[^>]*>/i,body=>body+status) : status+html;
    }
    html=applyClientIoPrintLayout(html);
    // View uses the same HTML as Download without waiting for a browser/PDF job.
    if(query.get("format")==="html") return new NextResponse(html,{headers:{...privateHeaders,
      "Content-Type":"text/html; charset=utf-8", "X-Content-Type-Options":"nosniff",
      "Content-Security-Policy":"sandbox allow-same-origin; default-src 'none'; style-src 'unsafe-inline' https:; img-src https: data:; font-src https: data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}});
    if(io.status==="approved" && !currentPreview) {
      const {data: signature,error}=await db.from("client_io_signatures").select("signed_pdf_path").eq("client_io_id",io.id).maybeSingle();
      if(error) throw new Error("Signed copy unavailable");
      if(signature?.signed_pdf_path) {
        const buffer=await downloadIoDocumentBuffer(db,"client-io-documents",signature.signed_pdf_path);
        if(!buffer) throw new Error("Signed PDF unavailable");
        const filename=(io.document_number || "Client-IO").replace(/[^a-zA-Z0-9_-]/g,"-");
        return new NextResponse(buffer as unknown as BodyInit,{headers:{...privateHeaders,"Content-Type":"application/pdf","Content-Disposition":`${query.get("view")==="1" ? "inline" : "attachment"}; filename="${filename}-Signed.pdf"`}});
      }
    }
    const result=await renderHtmlToPdf(html,INSERTION_ORDER_PDF_OPTIONS);
    if(!result.ok) throw new Error("PDF unavailable");
    const name=(io.document_number || "Client-IO").replace(/[^a-zA-Z0-9_-]/g,"-")+(currentPreview ? "-Current" : io.status==="approved" ? "-Approved" : "");
    return new NextResponse(result.buffer as unknown as BodyInit,{headers:{...privateHeaders,"Content-Type":"application/pdf",
      "Content-Disposition":`${query.get("view")==="1" ? "inline" : "attachment"}; filename="${name}.pdf"`}});
  } catch { return NextResponse.json({error:"Client IO is unavailable for this link. Please retry or contact Thinkway."},{status:403,headers:privateHeaders}); }
}
// Old open tabs must not approve without a signature.
export async function POST() {
 return NextResponse.json({error:"Please use Review & sign Client IO to sign the saved document."},{status:409,headers:privateHeaders});
}
