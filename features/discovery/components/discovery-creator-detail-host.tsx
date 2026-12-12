"use client";

import { useEffect, useState } from "react";

import { CreatorDetailSheet } from "@/features/campaigns/components/creator-detail-sheet-lazy";
import { loadCreatorCardProfile } from "@/features/discovery/lib/creator-card-cache";
import {
  CreatorDrawer,
  type CreatorDrawerSelection,
} from "@/features/campaign-decision-workspace/components/creator-drawer";
import type { UnifiedCreatorResult } from "@/lib/creators/types";

function resolveUnifiedId(selection: CreatorDrawerSelection | null): string | null {
  const id = selection?.id?.trim();
  if (!id) return null;
  if (id.startsWith("inf:") || id.startsWith("dis:")) return id;
  return id;
}

type Props = {
  selection: CreatorDrawerSelection | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreatorUpdated?: (creator: UnifiedCreatorResult) => void;
};

/** Opens full Discovery detail sheet when unified data exists; slim drawer as fallback. */
export function DiscoveryCreatorDetailHost({
  selection,
  open,
  onOpenChange,
  onCreatorUpdated,
}: Props) {
  const [result, setResult] = useState<{ id: string; creator: UnifiedCreatorResult | null } | null>(null);
  const unifiedId = resolveUnifiedId(selection);

  useEffect(() => {
    if (!open || !unifiedId) {
      setResult(null);
      return;
    }

    let cancelled = false;
    void loadCreatorCardProfile(unifiedId, "discovery").then(
      creator => { if (!cancelled) setResult({ id: unifiedId, creator }); },
      () => { if (!cancelled) setResult({ id: unifiedId, creator: null }); }
    );

    return () => {
      cancelled = true;
    };
  }, [open, unifiedId]);

  const resolved = result?.id === unifiedId ? result : null;
  if (open && unifiedId && selection && resolved?.creator !== null) {
    return (
      <CreatorDetailSheet
        creator={resolved?.creator ?? null}
        coreDetailLoaded={Boolean(resolved?.creator)}
        pendingIdentity={{ displayName: selection.displayName, handle: selection.handle, avatarUrl: selection.avatarUrl, profileUrl: selection.profileUrl }}
        open={open}
        onOpenChange={onOpenChange}
        onCreatorUpdated={onCreatorUpdated}
        presentation="discoveryPack"
        includeSavedAnalytics
      />
    );
  }

  return <CreatorDrawer creator={selection} open={open} onOpenChange={onOpenChange} />;
}
