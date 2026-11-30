"use client";
import { useState } from "react";
import { StarIcon } from "lucide-react";
import { useShortlistMutation } from "./shortlist-mutation-context";
export function ShortlistRecommendationButton({ shortlistId, itemId, rank, name, disabled }: { shortlistId: string; itemId: string; rank?: number; name: string; disabled: boolean }) {
  const mutation = useShortlistMutation();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  return <span className="inline-flex flex-col items-start">
    <button type="button" aria-pressed={Boolean(rank)} aria-label={rank ? "Remove recommendation " + rank + " for " + name : "Recommend " + name}
      title={rank ? "Recommendation " + rank + ". Click to remove star." : "Star as a high recommendation"}
      disabled={disabled || pending || mutation.busy} className={"inline-flex min-h-8 items-center gap-1 rounded px-1 text-xs disabled:opacity-50 " + (rank ? "text-amber-700" : "text-slate-500")}
      onClick={async event => {
        event.stopPropagation();
        setPending(true);
        setError("");
        try {
          await mutation.mutate({ action: "recommend", itemId, starred: !rank });
        } catch (error) {
          setError(error instanceof Error ? error.message : "Unable to save star. Try again.");
        } finally {
          setPending(false);
        }
      }}>
      <StarIcon className="size-4" fill={rank ? "currentColor" : "none"} aria-hidden="true" />{rank ?? "Recommend"}
    </button>{error && <span role="alert" className="text-xs text-red-600">{error}</span>}
  </span>;
}
