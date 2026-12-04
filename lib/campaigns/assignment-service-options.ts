import { canonicalPlatformKey, getDeliverableTypesForPlatform } from "./deliverable-taxonomy";
import { QUOTATION_POST_TYPES, postTypePlatformKey, quotationPostTypeLabel } from "@/lib/quotations/quotation-deliverable-types";

/** Assignment editing must expose the same services that can arrive from a quotation. */
export function assignmentServiceOptions(platform: string, selected: readonly string[] = []) {
  const key = canonicalPlatformKey(platform);
  const options = new Map(getDeliverableTypesForPlatform(key).map(type => [type.value, { value: type.value, label: type.label }]));
  for (const type of QUOTATION_POST_TYPES) {
    const requiredPlatform = postTypePlatformKey(type.value);
    if (!requiredPlatform || requiredPlatform === key) {
      if (!options.has(type.value)) options.set(type.value, { value: type.value, label: type.label });
    }
  }
  // Preserve visible, removable legacy selections instead of silently hiding them.
  for (const value of selected) {
    if (!options.has(value)) options.set(value, { value, label: quotationPostTypeLabel(value) });
  }
  return [...options.values()];
}
