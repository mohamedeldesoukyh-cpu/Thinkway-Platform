"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AddToShortlistDialog, type ShortlistOption } from "@/features/discovery/shortlists/components/add-to-shortlist-dialog";
import { addCreatorsToShortlistsV2 } from "@/features/discovery/shortlists/actions";
import { loadCreatorProfile } from "@/features/discovery/lib/load-creator-profile";
import type { UnifiedCreatorResult } from "@/lib/creators/types";
import styles from "./report.module.css";

export function ReportShortlist({ influencerId, accountId, options }: {
  influencerId: string; accountId: string; options: ShortlistOption[];
}) {
  const [shortlists, setShortlists] = useState(options);
  const [creator, setCreator] = useState<UnifiedCreatorResult | null>(null);
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState(false);
  const [busy, start] = useTransition();
  return <>
    <button className={styles.outlineButton} type="button" disabled={busy || added} onClick={() => start(async () => {
      try {
        const profile = creator ?? await loadCreatorProfile(influencerId);
        if (!profile) throw new Error("Creator profile could not be opened.");
        setCreator(profile);
        setOpen(true);
      } catch {
        toast.error("Couldn’t open the shortlist picker. Try again.");
      }
    })}>{added ? "Added to shortlist" : "Add to shortlist"}</button>
    {creator && <AddToShortlistDialog open={open} onOpenChange={setOpen} creators={[creator]} shortlists={shortlists}
      onShortlistsChange={setShortlists} busy={busy} onConfirm={({shortlistIds}) => start(async () => {
        try {
          const result = await addCreatorsToShortlistsV2({ shortlistIds, creators: [{ influencerId, platformAccountIds: [accountId] }] });
          if (!result.ok) throw new Error(result.message);
          const selected = shortlists.filter(option => shortlistIds.includes(option.id));
          setOpen(false);
          setAdded(true);
          toast.success(result.added === 0 ? "This creator is already on the selected shortlist." :
            selected.length === 1 ? 'Added to "' + selected[0].name + '" shortlist' : "Added to the selected shortlists");
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Couldn’t add this creator to the shortlist.");
        }
      })} />}
  </>;
}
