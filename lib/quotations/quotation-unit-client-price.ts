import { creatorFxRate } from "@/lib/commercial/creator-fx";

/** Store the row total in its cost currency, retaining precision until display rounding. */
export function unitClientPriceFromDisplay(
  displayUnitPrice: number,
  units: number,
  conversion: Parameters<typeof creatorFxRate>[0],
): number {
  if (!Number.isFinite(displayUnitPrice) || displayUnitPrice < 0 || !Number.isInteger(units) || units < 1) {
    throw new Error("Enter a valid unit price and repeat count.");
  }
  return displayUnitPrice / creatorFxRate(conversion) * units;
}
