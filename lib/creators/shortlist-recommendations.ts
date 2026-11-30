/** Ordered shortlist item IDs: first starred is recommendation 1. */
export function readRecommendationIds(metadata: unknown): string[] {
  const value = metadata && typeof metadata === "object" ? (metadata as Record<string, unknown>).recommendedCreatorIds : undefined;
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && id.length > 0))] : [];
}
export function recommendationRank(metadata: unknown, itemId: string): number | undefined {
  const index = readRecommendationIds(metadata).indexOf(itemId);
  return index < 0 ? undefined : index + 1;
}
export function compareRecommendations(a: { recommendationRank?: number }, b: { recommendationRank?: number }) {
  return (a.recommendationRank ?? Number.MAX_SAFE_INTEGER) - (b.recommendationRank ?? Number.MAX_SAFE_INTEGER);
}

/** Reordering must preserve membership and reject a stale dialog snapshot. */
export function validateRecommendationOrder(current: string[], order: unknown, expected: unknown): order is string[] {
  return Array.isArray(order) && Array.isArray(expected)
    && order.length === current.length && expected.length === current.length
    && expected.every((id, index) => id === current[index])
    && new Set(order).size === order.length
    && order.every(id => typeof id === "string" && current.includes(id));
}
