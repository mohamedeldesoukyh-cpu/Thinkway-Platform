import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { hasPermission } from "@/lib/auth/permissions";
import { getAuthContext } from "@/lib/auth/permissions-server";
import { ensurePrivilegedAal2 } from "@/lib/auth/mfa";
import { isPortalActor, resolveWorkspaceActor } from "@/lib/security/workspace-actor";

/** Batch the same internal actor, role override and MFA checks used by requirePermission. */
export async function searchPermissions(db: SupabaseClient, names: readonly string[]) {
  const context = await getAuthContext(db);
  if (!context.userId) return new Set<string>();
  if (isPortalActor((await resolveWorkspaceActor(db, context.userId)).kind)) return new Set<string>();
  if (!(await ensurePrivilegedAal2(db, context.roleSlug)).ok) return new Set<string>();
  if (context.roleSlug === "admin" || context.roleSlug === "super_admin") return new Set(names);
  const checks = await Promise.all(names.map(name => hasPermission(db, name)));
  return new Set(names.filter((_, index) => checks[index]));
}
