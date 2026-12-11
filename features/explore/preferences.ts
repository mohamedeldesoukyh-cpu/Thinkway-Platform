/** Per-account, per-browser preference; deliberately separate from authorization. */
export function exploreCookie(userId: string) { return `tw-explore-v1-${userId}`; }
export function mediaEntryDestination(value?: string) {
  return value === "visited" ? "/media" : "/explore?welcome=1";
}
export function guideStep(value: string | undefined, count: number) {
  const step = Number(value);
  return Number.isInteger(step) && step >= 1 && step <= count ? step - 1 : 0;
}
