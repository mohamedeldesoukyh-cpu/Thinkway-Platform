"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { EnrichmentScope } from "@/lib/creator-enrichment/enabled";
import type { UnifiedCreatorPlatform } from "@/lib/creators/types";
import { normalizeSocialPlatform } from "@/lib/social/normalize-platform";
import { ENRICHABLE_PLATFORMS, PLATFORM_LABELS } from "@/lib/social/platforms";

const SCOPES = [
  { id: "metrics", label: "Metrics", description: "Followers, engagement and supported publication data" },
  { id: "avatar", label: "Profile photo" },
  { id: "profile", label: "Profile details" },
  { id: "audience", label: "Audience data" },
  { id: "categories", label: "Categories" },
  { id: "all", label: "All supported data" },
] satisfies { id: EnrichmentScope; label: string; description?: string }[];

type RefreshSelectionDialogProps = {
  platforms: UnifiedCreatorPlatform[];
  selectedPlatformAccountId?: string | null;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
  onConfirm: (ids: string[], scope: EnrichmentScope) => void;
};

export function RefreshSelectionDialog({ platforms, selectedPlatformAccountId, onClose, onCloseAutoFocus, onConfirm }: RefreshSelectionDialogProps) {
  const scopeId = useId();
  const accounts = [...new Map(platforms.map((account) => [account.id, account])).values()].flatMap((account) => {
    const platform = normalizeSocialPlatform(account.platform);
    const handle = account.handle?.trim().replace(/^@+/, "");
    if (!platform || !ENRICHABLE_PLATFORMS.includes(platform) || (!handle && !account.profile_url?.trim())) return [];
    return [{ id: account.id, platform, handle, name: PLATFORM_LABELS[platform] }];
  });
  const current = accounts.find((account) => account.id === selectedPlatformAccountId) ?? accounts[0];
  const [selected, setSelected] = useState<string[]>(current ? [current.id] : []);
  const [scope, setScope] = useState<EnrichmentScope>("metrics");
  const selectedAccounts = accounts.filter((account) => selected.includes(account.id));
  const allSelected = accounts.length > 0 && selectedAccounts.length === accounts.length;
  const scopeDescription = SCOPES.find((option) => option.id === scope)?.description;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto rounded-2xl" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>Refresh Metrics</DialogTitle>
          <DialogDescription>Choose linked accounts and the data to update. A live refresh can use Apify credits.</DialogDescription>
        </DialogHeader>
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-semibold">Platforms</legend>
          {accounts.length > 1 ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground" aria-live="polite">{selectedAccounts.length} selected</span>
              <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(allSelected ? [] : accounts.map((account) => account.id))}>
                {allSelected ? "Clear selection" : "Select all"}
              </Button>
            </div>
          ) : null}
          {accounts.length ? <div className="max-h-48 divide-y overflow-auto rounded-lg border">
            {accounts.map((account) => (
              <label key={account.id} className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
                <input type="checkbox" className="size-4 accent-primary" checked={selected.includes(account.id)}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setSelected((ids) => checked ? [...new Set([...ids, account.id])] : ids.filter((id) => id !== account.id));
                  }} />
                <span className="font-medium">{account.name}</span>
                {account.handle ? <span dir="auto" className="truncate text-xs text-muted-foreground">@{account.handle}</span> : null}
              </label>
            ))}
          </div> : <p className="text-sm text-muted-foreground">There are no linked accounts eligible for refresh.</p>}
        </fieldset>
        <div className="space-y-2">
          <label htmlFor={scopeId} className="block text-sm font-semibold">Data to refresh</label>
          <select id={scopeId} value={scope} onChange={(event) => setScope(event.target.value as EnrichmentScope)}
            className="h-10 w-full rounded-lg border bg-background px-3 text-sm">
            {SCOPES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
          {scopeDescription ? <p className="text-xs text-muted-foreground">{scopeDescription}</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="button" disabled={!selectedAccounts.length} onClick={() => onConfirm(selectedAccounts.map((account) => account.id), scope)}>
            Refresh selected
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
