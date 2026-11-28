"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { CreatorPickerDialog } from "@/features/creators/picker/creator-picker-dialog";
import { addCreatorToCampaignShortlistAction } from "@/features/campaigns/creator-discovery-actions";
import { isAssignableCreator, unifiedToInfluencerSearch } from "@/lib/creators/adapters";
import type { InfluencerSearchResult } from "@/features/campaigns/types";
import type { UnifiedCreatorResult } from "@/lib/creators/types";

type CreatorBrowserDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (creator: InfluencerSearchResult) => void;
  campaignHeaderId?: string;
};

export function CreatorBrowserDialog({ open, onOpenChange, onSelect, campaignHeaderId }: CreatorBrowserDialogProps) {
  const [pending, startTransition] = useTransition();

  function confirm(creators: UnifiedCreatorResult[]) {
    if (pending || !creators.length) return;
    if (!campaignHeaderId) {
      const creator = unifiedToInfluencerSearch(creators[0]);
      if (!creator) { toast.error("Import this creator before assigning them to a line."); return; }
      onSelect(creator);
      onOpenChange(false);
      return;
    }
    startTransition(async () => {
      let added = 0;
      try {
        for (const creator of creators) {
          await addCreatorToCampaignShortlistAction(campaignHeaderId, creator);
          added++;
        }
        toast.success(`Added ${added} creator${added === 1 ? "" : "s"} to the campaign shortlist.`);
        onOpenChange(false);
      } catch (error) {
        toast.error(`${added ? `${added} added. ` : ""}${error instanceof Error ? error.message : "Could not add creators. Please try again."}`);
      }
    });
  }

  return <CreatorPickerDialog
    open={open} onOpenChange={next => { if (!pending) onOpenChange(next); }}
    container="dialog" panelLayout productionOnly title="Add creators"
    description={campaignHeaderId ? "Search by creator name or handle, then select creators for this campaign shortlist." : "Search by creator name or handle and choose a creator for this assignment."}
    selectionMode={campaignHeaderId ? "multi" : "single"} closeOnSingleSelection={false}
    onConfirm={confirm} onConfirmPending={pending}
    isRowDisabled={creator => pending || (!campaignHeaderId && !isAssignableCreator(creator))}
    confirmLabel="Add to campaign shortlist"
    formatConfirmLabel={count => count ? `Add ${count} creator${count === 1 ? "" : "s"} to campaign shortlist` : "Add to campaign shortlist"}
  />;
}
