export type ApprovedSaveTarget = {
  newQuotationId: string;
  versionNumber: number;
  itemIdMap: Record<string, string>;
};

/** Retain the created draft across save retries; cancellation never creates one. */
export async function resolveApprovedSaveTarget(
  target: { current: ApprovedSaveTarget | null },
  confirm: () => Promise<boolean>,
  create: () => Promise<ApprovedSaveTarget>,
): Promise<ApprovedSaveTarget | null> {
  if (target.current) return target.current;
  if (!await confirm()) return null;
  target.current = await create();
  return target.current;
}

export function revisionItemId(target: ApprovedSaveTarget | null, id: string): string {
  if (!target) return id;
  const mapped = target.itemIdMap[id];
  if (!mapped) throw new Error("Could not match the edited service to the new version. Your edits are still available.");
  return mapped;
}
