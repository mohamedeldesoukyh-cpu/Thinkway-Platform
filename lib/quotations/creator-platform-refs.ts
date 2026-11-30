import { z } from "zod";

// Unified browse emits inf:<uuid> and dis:<uuid>; raw UUIDs remain supported.
const unifiedCreatorId = z.string().refine(value => {
  const id = /^(inf|dis):/.test(value) ? value.slice(4) : value;
  return z.string().uuid().safeParse(id).success;
}, "Invalid unified creator reference");

export const creatorPlatformRefsSchema = z.array(z.object({
  unified_id: unifiedCreatorId.nullish(),
  influencer_id: z.string().uuid().nullish(),
  profile_id: z.string().uuid().nullish(),
})).max(100);
