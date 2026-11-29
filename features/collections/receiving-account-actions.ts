"use server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireFinancePermission, requirePermission } from "@/lib/auth/permissions-server";
import { planningDb } from "@/lib/supabase/governance-client";
import type { ReceivingAccount } from "./receiving-accounts";

export async function loadReceivingAccounts(purpose: "collection" | "creator" = "collection"): Promise<{ accounts: ReceivingAccount[]; error?: string }> {
  const db = await createSupabaseServerClient();
  const access = purpose === "creator" ? await requireFinancePermission(db, "finance.read") : await requirePermission(db, "collections.read");
  if ("error" in access) return { accounts: [], error: access.error };
  const result = await planningDb(db).rpc("collection_receiving_accounts");
  if (result.error) return { accounts: [], error: "Receiving accounts could not be loaded. Refresh and try again." };
  return { accounts: result.data ?? [] };
}
