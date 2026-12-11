export type PercentUnit = "percentage_points" | "fraction";
const formatter = new Intl.NumberFormat("en", { style:"percent", maximumFractionDigits:2 });

export function readPercentUnit(value: unknown): PercentUnit | undefined {
  if (value === "%" || value === "percent" || value === "percentage" || value === "percentage_points") return "percentage_points";
  if (value === "fraction" || value === "ratio" || value === "proportion") return "fraction";
  return undefined;
}

export function percentagePoints(value: number, unit: PercentUnit): number {
  return unit === "fraction" ? value * 100 : value;
}

export function formatPercent(value: number, unit: PercentUnit = "percentage_points"): string {
  return formatter.format(percentagePoints(value, unit) / 100);
}

/** Only call for breakdowns whose complete set of buckets represents the audience. */
export function fullDistributionUnit(values: readonly number[]): PercentUnit | undefined {
  if (values.length < 2 || values.some(value => !Number.isFinite(value) || value < 0)) return undefined;
  const sum = values.reduce((total,value) => total + value, 0);
  if (sum >= .98 && sum <= 1.02) return "fraction";
  if (sum >= 98 && sum <= 102) return "percentage_points";
  return undefined;
}
