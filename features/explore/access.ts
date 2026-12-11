import "server-only";
import { redirect } from "next/navigation";
import { getRequestAuth, createSupabaseServerClient } from "@/lib/supabase/server";
import { isPortalActor, resolveWorkspaceActor } from "@/lib/security/workspace-actor";
import { portalHomePath } from "@/lib/security/workspace-auth";
import { loadModuleAccess, moduleHome } from "@/lib/auth/module-access";
import { searchPermissions } from "@/lib/search/permissions";
import { destinations } from "./destinations";
import { isTransientAuthError } from "@/lib/auth/transient-auth-error";

export async function exploreAccess() {
  const { user, error } = await getRequestAuth();
  if (!user && isTransientAuthError(error)) throw new Error("Your session could not be verified. Please retry.");
  if (!user) redirect("/login?next=%2Fexplore");
  const db = await createSupabaseServerClient();
  const actor = await resolveWorkspaceActor(db, user.id, { failClosed: true });
  if (isPortalActor(actor.kind)) redirect(portalHomePath(actor.kind));
  if (actor.kind !== "internal") throw new Error("Workspace access could not be verified. Please retry.");
  const access = await loadModuleAccess(db);
  if (!access.media) redirect(moduleHome(access));
  return { user, db };
}

export async function allowedFeatures() {
  const { user, db } = await exploreAccess();
  const permissions = await searchPermissions(db, [...new Set(Object.values(destinations).flatMap(d => d.permissions))]);
  return { user, allowed: Object.keys(destinations).filter(id => destinations[id].permissions.every(p => permissions.has(p))) };
}
