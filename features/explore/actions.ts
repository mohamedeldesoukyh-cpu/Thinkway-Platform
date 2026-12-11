"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { allowedFeatures, exploreAccess } from "./access";
import { destinations } from "./destinations";
import { exploreCookie } from "./preferences";

async function remember(userId: string, always: boolean) {
  (await cookies()).set(exploreCookie(userId), always ? "always" : "visited", {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
    path: "/", maxAge: 60 * 60 * 24 * 365,
  });
}

export async function saveExplorePreference(always: boolean) {
  const { user } = await exploreAccess();
  await remember(user.id, always === true);
}

export async function enterFromExplore(form: FormData) {
  const { user, allowed } = await allowedFeatures();
  const id = String(form.get("feature") || "workspace");
  // Never accept a client-supplied URL. Recheck permission before leaving the guide.
  if (id !== "workspace" && !allowed.includes(id)) throw new Error("You do not have access to this feature.");
  const jar = await cookies();
  await remember(user.id, jar.get(exploreCookie(user.id))?.value === "always");
  redirect(id === "workspace" ? "/media" : destinations[id].href);
}
