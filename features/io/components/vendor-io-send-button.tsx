"use client";

import { VendorIoInfluencerCell } from "./vendor-io-influencer-cell";
import { startTransition, useActionState, useEffect, useId } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { sendVendorIoAction } from "@/features/io/actions";
import type { VendorIoRow } from "@/features/io/types";
import {
  vendorIoAllowsAction,
  vendorIoRowToLifecycleSnapshot,
} from "@/lib/document-lifecycle";
import { vendorIoEmailReadiness } from "@/lib/io/vendor-io-email-readiness";
import { hasValidVendorEmail } from "@/lib/io/vendor-io-delivery";
import { cn } from "@/lib/utils";
import { useRefreshCampaignAfterOperationalMutation } from "@/features/campaigns/hooks/campaign-operational-refresh";

const INITIAL_STATE = { ok: false } as const;

type VendorIoSendButtonProps = {
  row: VendorIoRow;
  size?: "sm" | "default";
  variant?: "default" | "outline" | "link";
  className?: string;
  /** Compact table label — avoids clipping “Mark as Delivered Manually”. */
  compact?: boolean;
  mode?: "email" | "manual" | "both";
};

export function VendorIoSendButton({
  row,
  size = "sm",
  variant = "default",
  className,
  compact = false,
  mode = "both",
}: VendorIoSendButtonProps) {
  const [state, action, pending] = useActionState(async (previous: { ok: boolean; message?: string }, form: FormData) => {
    try { return await sendVendorIoAction(previous, form); }
    catch { return { ok: false, message: 'The send request could not be confirmed. Refresh the IO and check its delivery history before retrying to avoid sending twice.' }; }
  }, INITIAL_STATE);
  const refreshCampaign = useRefreshCampaignAfterOperationalMutation();
  const readinessId = useId();
  const readiness = vendorIoEmailReadiness(row);
  const canEmail = hasValidVendorEmail(row.influencer_email);
  const snapshot = vendorIoRowToLifecycleSnapshot(row);
  const canSend = vendorIoAllowsAction(snapshot, "send");
  const canManual = vendorIoAllowsAction(snapshot, "mark_delivered_manually");
  const canResend = vendorIoAllowsAction(snapshot, "resend");

  useEffect(() => {
    if (!state.message) return;
    if (state.ok) { toast.success(state.message); refreshCampaign(); }
    else toast.error(state.message);
  }, [state, refreshCampaign]);

  // Document Lifecycle Engine owns visibility — completed actions disappear.
  if (mode === "manual" && !canManual) {
    return null;
  }

  const idleLabel = canResend && !canSend && row.delivery_method !== "manual" ? "Resend by Email" : "Send by Email";
  const pendingLabel = "Sending…";

  return (
    <form action={action} onSubmit={event => {
      event.preventDefault();
      if (pending) return;
      // Capture the submitter before pending disables the buttons. Otherwise a
      // manual-delivery button can lose its value and fall through to email.
      const submitter = (event.nativeEvent as SubmitEvent).submitter;
      const form = new FormData(event.currentTarget);
      form.set('delivery_method', submitter instanceof HTMLButtonElement && submitter.value === 'manual' ? 'manual' : 'email');
      if (form.get('delivery_method') === 'email' && !readiness.ready) return;
      startTransition(() => action(form));
    }} className="inline-flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={row.id} />
      <input type="hidden" name="campaign_header_id" value={row.campaign_header_id} />
      {mode !== "manual" && !canEmail && <VendorIoInfluencerCell creatorId={row.influencer_id} name={row.influencer_name} triggerLabel="Email missing — add email" />}
      {mode !== "manual" && <Button
        type="submit"
        size={size}
        variant={variant}
        disabled={pending || !readiness.ready}
        aria-describedby={!readiness.ready ? readinessId : undefined}
        className={cn(variant === "link" && "thinkway-campaign-link-btn", className)}
      >
        {pending ? pendingLabel : idleLabel}
      </Button>}
      {mode !== "email" && canManual && <Button type="submit" name="delivery_method" value="manual" variant="outline" size={size} disabled={pending}>
        {pending ? "Saving…" : compact ? "Mark Delivered" : "Mark delivered manually"}
      </Button>}
      {mode !== "manual" && !readiness.ready && <p id={readinessId} className="basis-full max-w-sm text-left text-xs text-muted-foreground">{readiness.reason}</p>}
      {pending && <p role="status" className="basis-full text-xs text-muted-foreground">Processing delivery. Preparing the PDF and sending can take a moment. Please wait before trying again.</p>}
      {!pending && state.message && <p role={state.ok ? 'status' : 'alert'} className={cn('basis-full text-xs', state.ok ? 'text-emerald-700' : 'text-destructive')}>{state.message}</p>}
    </form>
  );
}
