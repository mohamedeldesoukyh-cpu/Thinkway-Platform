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
  if (data?.terms_html) return data.terms_html;
  if (data?.generated_html_url) {
    const file = await downloadIoDocumentBuffer(db, "client-io-documents", data.generated_html_url);
    if (file) return file.toString("utf8");
  }
  throw new Error("No saved document exists for this version.");
}
