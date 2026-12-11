import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { exploreAccess } from "@/features/explore/access";
import { exploreCookie, mediaEntryDestination } from "@/features/explore/preferences";

export default async function MediaEntry() {
  const { user } = await exploreAccess();
  redirect(mediaEntryDestination((await cookies()).get(exploreCookie(user.id))?.value));
}
