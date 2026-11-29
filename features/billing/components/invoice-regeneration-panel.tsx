"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  showErrorToastOnce,
  showSuccessToastOnce,
} from "@/lib/ui/toast-once";

import { Button } from "@/components/ui/button";
import { formatDocumentNumberForDisplay } from "@/lib/documents/format-document-number";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  cancelInvoiceForReplacementAction,
  regenerateInvoiceAction,
  ungenerateInvoiceAction,
  type BillingActionState,
} from "@/features/billing/actions";
import { InvoiceRegenerateCoveragePanel } from "@/features/billing/components/invoice-regenerate-coverage-panel";
import type { InvoiceWorkspace } from "@/features/billing/types";
import { hasProtectedInvoiceAmounts } from "@/lib/billing/invoice-amount-protection";

type InvoiceRegenerationPanelProps = {
  invoice: InvoiceWorkspace;
  accountingCorrection?: boolean;
};

export function InvoiceRegenerationPanel({ invoice,accountingCorrection=false }: InvoiceRegenerationPanelProps) {
  const [mode, setMode] = useState<"ungenerate" | "regenerate" | "cancel" | null>(null);
  const [reason, setReason] = useState("");
  const handledUngenerateRef = useRef<string | null>(null);
  const handledRegenerateRef = useRef<string | null>(null);

  const [cancelState, cancelAction, cancelPending] = useActionState(async (previous: BillingActionState, form: FormData) => {
    const next = await cancelInvoiceForReplacementAction(previous, form);
    if (next.ok) { setMode(null); setReason(""); showSuccessToastOnce(next.message ?? "Invoice cancelled."); }
    return next;
  }, { ok: false } satisfies BillingActionState);
  const [ungenerateState, ungenerateAction, ungeneratePending] = useActionState(
    async (previous:BillingActionState,form:FormData)=>{
      const next=await ungenerateInvoiceAction(previous,form);
      if(next.ok){setMode(null);setReason("");}
      return next;
    },
    { ok: false } satisfies BillingActionState
  );
  const [regenerateState, regenerateAction, regeneratePending] = useActionState(
    async (previous:BillingActionState,form:FormData)=>{
      const next=await regenerateInvoiceAction(previous,form);
      if(next.ok){setMode(null);setReason("");}
      return next;
    },
    { ok: false } satisfies BillingActionState
  );

  useEffect(() => {
    if (!ungenerateState.message) return;
    const actionKey = `${ungenerateState.ok}:${ungenerateState.message}`;
    if (handledUngenerateRef.current === actionKey) return;
    handledUngenerateRef.current = actionKey;

    if (ungenerateState.ok) {
      showSuccessToastOnce(ungenerateState.message, { id: "invoice-ungenerate" });
    } else {
      showErrorToastOnce(ungenerateState.message, { id: "invoice-ungenerate" });
    }
  }, [ungenerateState.message, ungenerateState.ok]);

  useEffect(() => {
    if (!regenerateState.message) return;
    const actionKey = `${regenerateState.ok}:${regenerateState.message}`;
    if (handledRegenerateRef.current === actionKey) return;
    handledRegenerateRef.current = actionKey;

    if (regenerateState.ok) {
      showSuccessToastOnce(regenerateState.message, { id: "invoice-regenerate" });
    } else {
      showErrorToastOnce(regenerateState.message, { id: "invoice-regenerate" });
    }
  }, [regenerateState.message, regenerateState.ok]);

  const statusLabel =
    invoice.status === "void"
      ? "Cancelled"
      : invoice.regeneration_status === "pending_regeneration"
        ? "Pending regeneration"
        : invoice.regeneration_status === "regenerated"
          ? `Regenerated (v${invoice.version_number})`
          : "Active";
  const statusPill =
    invoice.status === "void"
      ? "p-r"
      : invoice.regeneration_status === "pending_regeneration"
        ? "p-y"
        : invoice.regeneration_status === "regenerated"
          ? "p-b"
          : "p-g";

  const coverage = invoice.regeneration_coverage ?? null;
  const amountsProtected = hasProtectedInvoiceAmounts(invoice)&&!accountingCorrection;
  const regenerateBlocked = coverage?.case === "blocked";

  return (
    <>
      <div className="tw-pad tw-gov">
        <div className="tw-gov-copy">
          <div className="tw-lbl" style={{ marginBottom: 3 }}>
            Finance governance
          </div>
          <div className="tw-gov-hint">
            {accountingCorrection?'Accounting has unposted this invoice. Un-generate, correct the campaign lines, regenerate and submit again. Invoice and journal numbers are retained.':'Issued invoice amounts are protected. Unpost its Accounting journal before correcting it, or use a credit/debit note.'}
          </div>
        </div>
        <span className={`tw-p ${statusPill}`}>{statusLabel}</span>
        {!amountsProtected && invoice.status !== "void" && invoice.regeneration_status === "active" ? (
          <button type="button" className="tw-b sm" onClick={() => setMode("ungenerate")}>
            ↺ Un-generate invoice
          </button>
        ) : null}
        {!amountsProtected && invoice.status !== "void" && invoice.regeneration_status === "pending_regeneration" ? (
          <button type="button" className="tw-b sm pri" onClick={() => setMode("regenerate")}>
            ↺ Regenerate invoice
          </button>
        ) : null}
        {invoice.status !== "void" && <button type="button" className="tw-b sm" disabled={!accountingCorrection || invoice.amount_paid > 0 || invoice.regeneration_status !== "active"} title={invoice.amount_paid > 0 ? "Invoices with receipts cannot be cancelled." : !accountingCorrection ? "Unpost in Post to Accounting first." : "Cancel and generate a replacement manually"} onClick={() => setMode("cancel")}>Cancel invoice</button>}
        {invoice.ungenerate_reason ? (
          <p className="tw-gov-reason">Last un-generate reason: {invoice.ungenerate_reason}</p>
        ) : null}
      </div>

      <Dialog open={mode !== null} onOpenChange={() => setMode(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {mode === "cancel" ? "Cancel invoice" : mode === "ungenerate" ? "Un-generate invoice" : "Regenerate invoice"}
            </DialogTitle>
            <DialogDescription>
              {mode === "cancel" ? "This unpaid invoice will be retained as cancelled. Generate a replacement manually, including all cancelled assignments. Posting the replacement will restore and reverse the old pending JV and create a new JV. Invoices with receipts cannot be cancelled." : mode === "ungenerate"
                ? `Unlock lines linked to ${formatDocumentNumberForDisplay(invoice.document_number)}. Invoice number ${formatDocumentNumberForDisplay(invoice.document_number)} remains reserved.`
                : `Refresh totals from corrected campaign lines. Invoice ${formatDocumentNumberForDisplay(invoice.document_number)} will be re-locked.`}
            </DialogDescription>
          </DialogHeader>
          <form
            action={mode === "cancel" ? cancelAction : mode === "ungenerate" ? ungenerateAction : regenerateAction}
            className="grid gap-3"
          >
            {mode === "regenerate" && coverage ? (
              <InvoiceRegenerateCoveragePanel coverage={coverage} />
            ) : null}
            <input type="hidden" name="invoice_id" value={invoice.id} /><input type="hidden" name="version" value={invoice.version_number} />{mode === "cancel" && cancelState.message && !cancelState.ok && <p role="alert">{cancelState.message}</p>}
            <div className="grid gap-2">
              <Label htmlFor="gov_reason">Reason (required)</Label>
              <Textarea
                id="gov_reason"
                name="reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                rows={3}
                placeholder="Operational correction, pricing error, scope change…"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setMode(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant={mode === "ungenerate" || mode === "cancel" ? "destructive" : "default"}
                disabled={
                  (mode === "cancel" ? cancelPending : mode === "ungenerate" ? ungeneratePending : regeneratePending) ||
                  !reason.trim() ||
                  (mode === "regenerate" && regenerateBlocked)
                }
              >
                {mode === "cancel" ? (cancelPending ? "Cancelling…" : "Confirm cancel invoice") : mode === "ungenerate"
                  ? ungeneratePending
                    ? "Un-generating…"
                    : "Confirm un-generate"
                  : regeneratePending
                    ? "Regenerating…"
                    : "Regenerate invoice"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
