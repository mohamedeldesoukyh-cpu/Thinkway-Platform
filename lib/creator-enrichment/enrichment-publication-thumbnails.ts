import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchImageBuffer } from "@/lib/creators/publication-preview-proxy";
import { canonicalPublicationUrl, isStoredCreatorPublicationThumbnail } from "@/lib/creators/publication-evidence";
import { resolveCreatorRecentPublicationThumbnail, shouldProxyPublicationMediaUrl } from "@/lib/creators/recent-publication-thumb";
import type { CreatorRecentPublication } from "@/lib/creators/types";
import { CREATOR_AVATARS_BUCKET, extensionForContentType } from "@/lib/discovery-import/import-avatar-storage";

/** Persist recent public post covers while the already-returned CDN URLs are fresh. */
export async function storeRecentPublicationThumbnails(
  supabase: SupabaseClient,
  accountId: string,
  publications: CreatorRecentPublication[]
): Promise<CreatorRecentPublication[]> {
  const output = [...publications];
  const bucket = supabase.storage.from(CREATOR_AVATARS_BUCKET);
  const candidates = publications.flatMap((publication, index) => {
    if (isStoredCreatorPublicationThumbnail(publication.thumbnail)) return [];
    const src = resolveCreatorRecentPublicationThumbnail(publication);
    const identity = publication.platformPostId || canonicalPublicationUrl(publication.url);
    return src && identity && shouldProxyPublicationMediaUrl(src) ? [{ publication, index, src, identity }] : [];
  }).slice(0, 12);

  for (let start = 0; start < candidates.length; start += 4) {
    await Promise.all(candidates.slice(start, start + 4).map(async ({ publication, index, src, identity }) => {
      try {
        const image = await fetchImageBuffer(src, { timeoutMs: 1_500 });
        if (!image.ok || !["image/jpeg", "image/png", "image/webp"].includes(image.contentType)) return;
        const objectId = createHash("sha256").update(identity).digest("hex");
        const path = `publication-thumbnails/${accountId}/${objectId}.${extensionForContentType(image.contentType)}`;
        const { error } = await bucket.upload(path, image.buffer, {
          contentType: image.contentType,
          upsert: true,
          cacheControl: "86400",
        });
        if (!error) output[index] = { ...publication, thumbnail: bucket.getPublicUrl(path).data.publicUrl };
      } catch {
        // A cover upload failure must not block the publication or other metrics.
      }
    }));
  }
  return output;
}
