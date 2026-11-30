import { NextResponse } from "next/server";
import { z } from "zod";
import { assertCsrfRequest } from "@/lib/security/csrf";
import { setShortlistCreatorRecommendation } from "@/features/discovery/shortlists/actions";
import { bulkRemoveCreatorsFromShortlist } from "@/features/discovery/shortlists/bulk-actions";
import { loadShortlistMovements } from "@/features/discovery/shortlists/queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Keep the short, sequential authorization/write calls near the Frankfurt database.
export const preferredRegion = "fra1";

const inputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("recommend"), itemId: z.string().uuid(), starred: z.boolean() }),
  z.object({ action: z.literal("remove"), itemIds: z.array(z.string().uuid()).min(1).max(500) }),
]);
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Route-handler invalidation marks future reads stale without rebuilding the current RSC tree. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!assertCsrfRequest(request).ok) return reply({ ok: false, message: "Request origin rejected." }, 403);
  const id = z.string().uuid().safeParse((await context.params).id);
  const input = inputSchema.safeParse(await request.json().catch(() => null));
  if (!id.success || !input.success) return reply({ ok: false, message: "Invalid shortlist change." }, 400);
  try {
    // Reuse the authenticated, permission-checked actions and their conflict/status guards.
    if (input.data.action === "recommend") {
      const result = await setShortlistCreatorRecommendation(id.data, input.data.itemId, input.data.starred);
      if (!result.ok) return reply(result, 409);
      return reply({ ok: true, patch: { recommendationIds: result.recommendationIds } });
    }
    const result = await bulkRemoveCreatorsFromShortlist(id.data, input.data.itemIds);
    if (!result.ok) return reply(result, 409);
    const supabase = await createSupabaseServerClient();
    const movements = await loadShortlistMovements(supabase, id.data);
    return reply({ ok: true, message: result.message, patch: { removedIds: result.removedIds, movements } });
  } catch {
    return reply({ ok: false, message: "Unable to confirm the change. Refresh to check the latest state before trying again." }, 500);
  }
}
