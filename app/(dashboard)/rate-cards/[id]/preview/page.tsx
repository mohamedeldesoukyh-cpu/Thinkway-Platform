import { notFound } from "next/navigation";
import { DocumentPreviewClient } from "@/features/discovery/document-preview/document-preview-client";
import { requirePermission } from "@/lib/auth/permissions-server";
import { documentReturnPath } from "@/lib/navigation/document-return";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/validation/uuid";

const titles = {
  "creator-list": ["Creator list", "قائمة المبدعين"],
  "creator-list-details": ["Creator list details", "تفاصيل قائمة المبدعين"],
  "client-list-by-name": ["Client list by name", "قائمة العميل حسب الاسم"],
} as const;

export default async function RateCardPreviewPage({ params, searchParams }: {
  params: Promise<{id: string}>;
  searchParams: Promise<{template?: string; lang?: string; returnTo?: string}>;
}) {
  const { id } = await params;
  const { template, lang, returnTo } = await searchParams;
  if (!isUuid(id) || typeof template !== "string" || !Object.hasOwn(titles, template)) notFound();
  const db = await createSupabaseServerClient();
  if ("error" in await requirePermission(db, "rate_cards.read")) notFound();
  const title = titles[template as keyof typeof titles][lang === "ar" ? 1 : 0];
  const query = new URLSearchParams({ template, lang: lang === "ar" ? "ar" : "en", format: "html", download: "0" });
  return <DocumentPreviewClient contained src={`/api/rate-cards/${id}/export?${query}`} title={title}
    toolbarLeft={<h1 className="text-xs font-medium">{title}</h1>}
    closeHref={documentReturnPath(returnTo, "/rate-cards")} />;
}
