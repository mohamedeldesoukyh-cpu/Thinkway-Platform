/** Development defaults to the new card. The public flag is an explicit override. */
export const creatorCardV2 = process.env.NEXT_PUBLIC_CREATOR_CARD_V2 === "1" ||
  (process.env.NEXT_PUBLIC_CREATOR_CARD_V2 !== "0" &&
    (process.env.NEXT_PUBLIC_THINKWAY_ENV === "development" ||
      process.env.NEXT_PUBLIC_THINKWAY_ENV === "local" ||
      process.env.NODE_ENV !== "production"));

export function creatorCardDensity(density: "cell" | "row" | "card" | "drawer") {
  return creatorCardV2 ? density : undefined;
}
