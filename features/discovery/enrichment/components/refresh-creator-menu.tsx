"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDownIcon, Loader2Icon, RefreshCwIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { RefreshSelectionDialog } from "./refresh-selection-dialog";
import type { EnrichmentScope } from "@/lib/creator-enrichment/enabled";
import type { UnifiedCreatorPlatform, UnifiedCreatorResult } from "@/lib/creators/types";
import { cn } from "@/lib/utils";

import { refreshCreatorSelectedAccountsAction } from "../actions";
import { pollCreatorAfterRefresh } from "../poll-creator-refresh";
import {
  isEnrichmentInProgress,
  resolveCreatorEnrichmentStatus,
  syncStatusToEnrichmentStatus,
  type CreatorEnrichmentStatus,
} from "../status";
import { useManualRefreshFlow } from "../use-manual-refresh-flow";
import { useRefreshMetricsProgressCircle } from "../use-refresh-metrics-progress-circle";
import { ManualRefreshConfirmDialog } from "./manual-refresh-confirm-dialog";
import { RefreshMetricsProgressCircle } from "./refresh-metrics-progress-circle";

type RefreshCreatorMenuProps = {
  includeSavedAnalytics?: boolean;
  influencerId: string;
  unifiedId?: string | null;
  enrichmentStatus?: CreatorEnrichmentStatus | null;
  size?: "xs" | "sm" | "default";
  variant?: "outline" | "ghost" | "secondary" | "default";
  className?: string;
  platforms: UnifiedCreatorPlatform[];
  selectedPlatformAccountId?: string | null;
  onStatusChange?: (status: CreatorEnrichmentStatus) => void;
  onCreatorUpdated?: (creator: UnifiedCreatorResult) => void;
};

export function RefreshCreatorMenu({
  influencerId,
  unifiedId,
  enrichmentStatus,
  size = "sm",
  variant = "outline",
  className,
  platforms,
  selectedPlatformAccountId,
  includeSavedAnalytics,
  onStatusChange,
  onCreatorUpdated,
}: RefreshCreatorMenuProps) {
  const displayStatus = resolveCreatorEnrichmentStatus(enrichmentStatus);
  const pollActiveRef = useRef(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [selectionOpen, setSelectionOpen] = useState(false);
  const {
    isPending,
    dialogOpen,
    setDialogOpen,
    assessment,
    scopeLabel,
    requestRefresh,
    chooseRefreshSource,
  } = useManualRefreshFlow({
    includeSavedAnalytics,
    onStatusChange,
    onCreatorUpdated,
  });
  const inProgress = isPending || isEnrichmentInProgress(displayStatus);
  const progress = useRefreshMetricsProgressCircle({
    enrichmentStatus: displayStatus,
    isPending,
  });

  useEffect(() => {
    if (!unifiedId || !influencerId) return;
    if (!isEnrichmentInProgress(displayStatus)) {
      pollActiveRef.current = false;
      return;
    }
    if (pollActiveRef.current) return;
    pollActiveRef.current = true;

    void pollCreatorAfterRefresh(
      { unifiedId, influencerId },
      {
        includeSavedAnalytics,
        onStatusChange: (syncStatus) => {
          onStatusChange?.(syncStatusToEnrichmentStatus(syncStatus));
        },
        onUpdated: (creator) => {
          onCreatorUpdated?.(creator);
          onStatusChange?.(resolveCreatorEnrichmentStatus(creator.enrichment_status));
        },
        onComplete: (syncStatus) => {
          pollActiveRef.current = false;
          onStatusChange?.(syncStatusToEnrichmentStatus(syncStatus));
        },
      }
    ).catch(() => {
      pollActiveRef.current = false;
      onStatusChange?.("failed");
    });
  }, [displayStatus, includeSavedAnalytics, influencerId, onCreatorUpdated, onStatusChange, unifiedId]);

  return (
    <>
      <span className="inline-flex items-center gap-1.5">
        {progress ? <RefreshMetricsProgressCircle progress={progress} /> : null}
        <Button
          ref={triggerRef}
          type="button"
          size={size}
          variant={variant}
          disabled={inProgress}
          className={cn("gap-1", className)}
          aria-haspopup="dialog"
          aria-live="polite"
          onClick={() => setSelectionOpen(true)}
        >
          {inProgress ? <Loader2Icon className="size-3.5 animate-spin" aria-hidden /> : <RefreshCwIcon aria-hidden />}
          Refresh Metrics
          <ChevronDownIcon className="opacity-60" aria-hidden />
        </Button>
      </span>

      {selectionOpen ? (
        <RefreshSelectionDialog
          platforms={platforms}
          selectedPlatformAccountId={selectedPlatformAccountId}
          onClose={() => setSelectionOpen(false)}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            triggerRef.current?.focus();
          }}
          onConfirm={(platformAccountIds, scope: EnrichmentScope) => {
            setSelectionOpen(false);
            requestRefresh({
              influencerId,
              unifiedId,
              scope,
              platformAccountIds,
              refreshAction: (id, source) => refreshCreatorSelectedAccountsAction(id, platformAccountIds, scope, source),
              onStatusChange,
              onCreatorUpdated,
            });
          }}
        />
      ) : null}

      <ManualRefreshConfirmDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        assessment={assessment}
        scopeLabel={scopeLabel}
        isSubmitting={isPending}
        onChoose={chooseRefreshSource}
      />
    </>
  );
}
