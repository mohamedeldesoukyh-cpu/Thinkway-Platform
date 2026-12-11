import { resolveCommercialDocuments } from "@/features/client-workspace/commercial-documents";
import { loadCommercialIo } from "@/features/client-workspace/load-commercial-io";
import { signClientIoAction } from "@/features/io/sign-client-io-action";
import { approvedClientIoHtml } from "@/lib/io/client-io-email-attachment";
import {formatDocumentNumberForDisplay} from "@/lib/documents/format-document-number";
import type { Metadata } from "next";
import { loadClientSigningSession } from "@/lib/io/client-io-signing-session";
import { createIoDocumentSignedUrl } from "@/lib/io/io-document-storage";
import { VendorIoSigningForm } from "@/features/io/components/vendor-io-signing-form";
import { vendorIoSigningPreview } from "@/lib/io/vendor-io-signing-preview";
import { applyMobileDocumentLayout } from "@/lib/reports/document/mobile-document-layout";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata: Metadata = { title: "Review & Sign your IO | Thinkway", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function ClientIoApprovalPage({ searchParams }: { searchParams: Promise<{ signing_token?: string; token?: string; io?: string; sign?: string }> }) {
  const params = await searchParams;
  let token = params.signing_token ?? params.token;
  let session;
  try {
    if(params.sign) {
      const access=await resolveCommercialDocuments(params.sign);
      const current=await loadCommercialIo(access.db,access.campaignId);
      if(!current.io || current.io.id!==params.io || !current.approvalToken) throw new Error("APPROVAL_INVALID");
      token=current.approvalToken;
    }
    session = await loadClientSigningSession({ token, ioId: token ? undefined : params.io }); }
  catch (error) {
    const message=error instanceof Error ? error.message : "";
    const explanation=message.includes("SUPERSEDED") ? "A newer IO has been issued. Please use the latest email from Thinkway."
      : message.includes("EXPIRED") ? "This link has expired. Please ask Thinkway for a new signing link."
      : message.includes("IO has changed") ? message : "This IO is not available to sign. Please use the link in your email or contact Thinkway.";
    return <main className="mx-auto max-w-xl px-5 py-16"><h1 className="text-2xl font-semibold">Signing link unavailable</h1><p className="mt-3 text-muted-foreground">{explanation}</p></main>;
  }
  const { io, signature }=session;
  const downloadUrl=signature ? await createIoDocumentSignedUrl(session.db,"client-io-documents",signature.signed_pdf_path) : null;
  const html=signature?.signed_html ?? (session.alreadyApproved && io.approved_at && io.terms_html ? approvedClientIoHtml(io.terms_html,io.approved_at) : io.terms_html ?? "");
  // Presentation-only responsive styles; signing preserves the untouched document snapshot.
  return <main className="min-h-screen bg-slate-50 px-4 py-7 text-slate-900 sm:px-6 sm:py-10">
    <div className="mx-auto max-w-4xl space-y-6">
      <header><p className="text-sm font-bold tracking-wide text-blue-700">THINKWAY MEDIA</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">{session.alreadyApproved ? "Your approved IO" : "Review & sign your IO"}</h1>
        <p className="mt-2 text-slate-600">{formatDocumentNumberForDisplay(io.document_number)} · {session.brandName}</p>
        {!session.alreadyApproved && <p className="mt-2 text-sm text-slate-500">Review the document and its terms below, then draw your signature or type your name to sign.</p>}</header>
      <iframe title="Your Client Insertion Order" sandbox="" referrerPolicy="no-referrer"
        srcDoc={applyMobileDocumentLayout(session.alreadyApproved ? html : vendorIoSigningPreview(html))} className="h-[65vh] min-h-[400px] w-full rounded-2xl border border-slate-200 bg-white" />
      {session.alreadyApproved ? <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
        <h2 className="text-xl font-semibold">{signature ? "Signed & approved" : "Already approved"}</h2>
        <p className="mt-2">{signature ? `Thank you, ${signature.signer_name}. Your signature has been saved.` : "This IO was previously approved. No further action is needed."}</p>
        {downloadUrl && <a href={downloadUrl} className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-emerald-800 px-5 font-semibold text-white">Download signed PDF</a>}
      </section> : <VendorIoSigningForm signAction={signClientIoAction} requireEmail token={session.token} ioId={session.token ? undefined : io.id} documentHash={session.documentHash!} />}
    </div>
  </main>;
}
