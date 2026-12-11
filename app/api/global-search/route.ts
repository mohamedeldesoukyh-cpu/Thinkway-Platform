import { NextResponse } from "next/server";
import { ensurePrivilegedAal2 } from "@/lib/auth/mfa";
import { loadModuleAccess } from "@/lib/auth/module-access";
import { resolveWorkspaceActor } from "@/lib/security/workspace-actor";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient, getRequestAuth } from "@/lib/supabase/server";
import { recordSearchTerm } from "@/lib/search/navigation";
import { searchPermissions } from "@/lib/search/permissions";
import { recordPermissions, searchRecords } from "@/lib/search/records";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  const { user, error, roleSlug } = await getRequestAuth();
  if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  const db = await createSupabaseServerClient();
  const [actor, modules] = await Promise.all([resolveWorkspaceActor(db, user.id, { failClosed: true }), loadModuleAccess(db)]);
  if (actor.kind !== "internal" || (!modules.media && !modules.accounting)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  }
  const rate = consumeRateLimit({ category: "read", identity: user.id + ":global-search" });
  if (!rate.allowed) return NextResponse.json({ error: "Try again shortly" }, {
    status: 429, headers: { ...headers, "Retry-After": String(rate.retryAfterSec) },
  });

  const body = await request.json().catch(() => null);
  const query = typeof body?.query === "string" ? recordSearchTerm(body.query.slice(0, 160)) : "";
  if (query.length < 3) return NextResponse.json({ items: [], partial: false }, { headers });
  const accounting = modules.accounting &&
    (await ensurePrivilegedAal2(db, modules.manage ? "finance" : roleSlug)).ok;
  const permissions = modules.media ? await searchPermissions(db, recordPermissions) : new Set<string>();
  return NextResponse.json(await searchRecords(db, permissions, { ...modules, accounting }, query, request.signal), { headers });
}
