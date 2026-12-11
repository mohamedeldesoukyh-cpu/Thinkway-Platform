import { approvedClientIoHtml } from "./client-io-email-attachment";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { downloadIoDocumentBuffer } from "./io-document-storage";

/** Caller authorizes client_ios.read; RLS scopes the record and storage access.
 * Never regenerate an issued version from today's campaign values.
 */
export async function loadSavedClientIoHtml(db: SupabaseClient<Database>, id: string): Promise<string> {
  const {data, error} = await db.from("client_ios")
    .select("terms_html, generated_html_url").eq("id", id).maybeSingle();
  if (error) throw new Error("Unable to load the saved Client IO.");
  const saved = data as {terms_html: string | null; generated_html_url: string | null} | null;
  if (saved?.terms_html) return saved.terms_html;
  if (saved?.generated_html_url) {
    const file = await downloadIoDocumentBuffer(db, "client-io-documents", saved.generated_html_url);
    if (file) return file.toString("utf8");
  }
  throw new Error("No saved document exists for this version.");
}

export async function loadApprovedClientIoHtml(db: SupabaseClient<Database>, id: string): Promise<string> {
  const {data,error}=await db.from("client_ios").select("status,approved_at,client_io_signatures(signed_html)").eq("id",id).maybeSingle();
  if(error || !data) throw new Error("Unable to load Client IO approval details.");
  const io=data as unknown as {status:string;approved_at:string|null;client_io_signatures:{signed_html:string}[]|{signed_html:string}|null};
  const evidence=Array.isArray(io.client_io_signatures) ? io.client_io_signatures[0] : io.client_io_signatures;
  if(evidence?.signed_html) return evidence.signed_html;
  const html=await loadSavedClientIoHtml(db,id);
  return io.status==="approved" && io.approved_at ? approvedClientIoHtml(html,io.approved_at) : html;
}
