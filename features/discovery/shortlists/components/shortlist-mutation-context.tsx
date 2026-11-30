// Inherits the client boundary from the shortlist workspace and recommendation button.
import { createContext, useContext } from "react";
import type { ShortlistMutationPatch } from "../mutation-patch";

export const ShortlistMutationContext = createContext<{
  busy: boolean;
  mutate: (input: { action: "recommend"; itemId: string; starred: boolean } | { action: "remove"; itemIds: string[] }) => Promise<void>;
} | null>(null);

export function useShortlistMutation() {
  const context = useContext(ShortlistMutationContext);
  if (!context) throw new Error("Shortlist mutation provider is missing");
  return context;
}

export async function requestShortlistMutation(shortlistId: string, input: Parameters<NonNullable<React.ContextType<typeof ShortlistMutationContext>>["mutate"]>[0]) {
  const response = await fetch(`/api/discovery/shortlists/${encodeURIComponent(shortlistId)}/mutations`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
  const result = await response.json() as { ok: boolean; message?: string; patch?: ShortlistMutationPatch };
  if (!response.ok || !result.ok || !result.patch) throw new Error(result.message ?? "Unable to save. Refresh to check the latest state before trying again.");
  return result;
}
