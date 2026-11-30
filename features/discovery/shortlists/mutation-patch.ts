import { orderShortlistCreators } from "./shortlist-creator-order";
import type { ShortlistDetail, ShortlistMovementRow } from "./types";

export type ShortlistMutationPatch = {
  removedIds?: string[];
  recommendationIds?: string[];
  movements?: ShortlistMovementRow[];
};

/** Apply only confirmed server changes; retain profiles, selection inputs and commercial data. */
export function applyShortlistMutationPatch(detail: ShortlistDetail, patch: ShortlistMutationPatch): ShortlistDetail {
  const removed = new Set(patch.removedIds ?? []);
  let creators = detail.creators.filter(item => !removed.has(item.item_id));
  if (patch.recommendationIds) {
    const ranks = new Map(patch.recommendationIds.map((id, index) => [id, index + 1]));
    creators = orderShortlistCreators(creators.map(item => ({ ...item, recommendationRank: ranks.get(item.item_id) })), detail.creatorOrder);
  }
  return { ...detail, creators, movements: patch.movements ?? detail.movements };
}
