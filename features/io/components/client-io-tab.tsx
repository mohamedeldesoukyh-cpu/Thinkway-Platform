"use client";
import { formatDocumentNumberForDisplay } from "@/lib/documents/format-document-number";


import { isClientIoGenerated } from "@/lib/campaigns/sync-campaign-header-status";

import { CampaignMoneyTotal } from "@/features/campaigns/components/campaign-money";
import { assignmentClientBilling } from "@/lib/assignments/client-billing-commercial";
import { formatMoney } from "@/features/campaigns/utils";
import Link from "next/link";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ensureClientIoForCampaignAction } from "@/features/io/actions";
import type { ClientIoComposerAssignment } from "@/features/io/components/client-io-assignment-composer";
import { ClientIoForm } from "@/features/io/components/client-io-form";
import {
  AuroraEmptyState,
  AuroraStatusPill,
  CampaignWorkspaceFrame,
} from "@/features/campaigns/components/aurora/campaign-workspace-frame";
import type {
  ClientIoRow,
  ClientIoSendHistoryEntry,
  ClientIoSendRecipient,
  ClientIoVersionSummary,
} from "@/features/io/types";
import type { ClientIoMilestoneDraft } from "@/lib/io/client-io-milestones";

const INITIAL_STATE = { ok: false } as const;

type Props = {
  campaignId: string;
  campaignName: string;
  io: ClientIoRow | null;
  recipients: ClientIoSendRecipient[];
  sendHistory?: ClientIoSendHistoryEntry[];
  senderName?: string | null;
  currencyCode?: string;
  campaignStartDate?: string | null;
  campaignEndDate?: string | null;
  assignments?: ClientIoComposerAssignment[];
  versions?: ClientIoVersionSummary[];
  milestones?: ClientIoMilestoneDraft[];
  /** Deep-link (?io=) expands the document workspace. */
  forceOpenRegister?: boolean;
};

function statusTone(
  status: string | undefined
): "green" | "blue" | "amber" | "rose" | "mut" {
  if (status === "approved") return "green";
  if (status === "rejected") return "rose";
  if (status === "sent" || status === "under_client_review") return "blue";
  if (status === "generated") return "amber";
  return "mut";
}

export function ClientIoTab({
  campaignId,
  campaignName,
  io,
  recipients,
  sendHistory = [],
  senderName = null,
  currencyCode = "USD",
  campaignStartDate = null,
  campaignEndDate = null,
  assignments = [],
  versions = [],
  milestones = [],
  forceOpenRegister = false,
}: Props) {
  const [ensureState, ensureAction, ensuring] = useActionState(
    ensureClientIoForCampaignAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (!ensureState.message) return;
    if (ensureState.ok) toast.success(ensureState.message);
    else toast.error(ensureState.message);
  }, [ensureState]);

  const latestSend = sendHistory[0] ?? null;

  const setupAction = (
    <form action={ensureAction}>
      <input type="hidden" name="campaign_header_id" value={campaignId} />
      <Button
        type="submit"
        disabled={ensuring}
        className="thinkway-campaign-btn thinkway-campaign-btn-primary"
      >
        {ensuring ? "Setting up…" : "Set up Client IO"}
      </Button>
    </form>
  );

  if (!io) {
    return (
      <CampaignWorkspaceFrame
        title="Client IO"
        subtitle={`Campaign-level insertion order for ${campaignName}`}
        status={<AuroraStatusPill tone="mut">Not set up</AuroraStatusPill>}
        stats={[
          { key: "documents", label: "Documents", value: "0", tone: "mut" },
          { key: "generated", label: "Generated", value: "0", tone: "mut" },
          { key: "sent", label: "Sent", value: "0", tone: "mut" },
          { key: "approved", label: "Approved", value: "0", tone: "mut" },
          { key: "pending", label: "Pending", value: "0", tone: "mut" },
        ]}
        empty={
          <AuroraEmptyState
            title="Client IO is not available yet."
            description="This stage unlocks after Assignments are ready. Commercial owns the next action: generate the Client IO so the client can approve commercial terms."
            action={setupAction}
          />
        }
      />
    );
  }

  return (
    <CampaignWorkspaceFrame
      title="Client IO"
      subtitle={`${io.document_number ?? "CIO"} · ${campaignName}`}
      status={
        <AuroraStatusPill tone={statusTone(io.status)}>
          {io.status.replaceAll("_", " ")}
        </AuroraStatusPill>
      }
      tools={
        <Button asChild variant="outline" size="sm" className="thinkway-campaign-btn">
          <Link href={`/ios/client?io=${io.id}`}>Open register</Link>
        </Button>
      }
      stats={[
        {
          key: "documents",
          label: "Documents",
          value: "1",
        },
        {
          key: "generated",
          label: "Generated",
          value: String(versions.length ? versions.filter(isClientIoGenerated).length : Number(isClientIoGenerated(io))),
          tone: "blue",
        },
        {
          key: "sent",
          label: "Sent",
          value: io.sent_at || latestSend ? "Yes" : "No",
          tone: io.sent_at || latestSend ? "blue" : "mut",
        },
        {
          key: "approved",
          label: "Approved",
          value: io.status === "approved" ? "Yes" : "No",
          tone: io.status === "approved" ? "pos" : "mut",
        },
        {
          key: "pending",
          label: "Pending",
          value:
            io.status === "approved" || io.status === "rejected" ? "No" : "Yes",
          tone:
            io.status === "approved" || io.status === "rejected" ? "mut" : "amber",
        },
        {
          key: "amount",
          band: "Internal — document snapshot",
          internal: true,
          label: io.generated_total ? `Generated total · ${io.generated_total.assignmentCount} assignments · incl. VAT` : "Selected total · incl. fees & VAT",
          value: io.generated_total ? formatMoney(io.generated_total.amount, io.generated_total.currency) : <CampaignMoneyTotal currency={currencyCode} amounts={assignments.filter(row => io.selected_assignment_ids.includes(row.id)).map(row => ({ amount: assignmentClientBilling(row).totalBilling, currency: row.currency_code || currencyCode, override: row.revenue_fx_override }))} />,
          tone: "blue",
        },
      ]}
      detailsLabel="Document & delivery details"
      detailsLayout="cards"
      details={
        <div className="thinkway-aurora-doc-meta">
          <div className="thinkway-aurora-doc-panel">
            <div className="eyebrow">Terms & recipients</div>
            <div className="thinkway-aurora-doc-row">
              <span className="dk">Document currency</span>
              <span className="dv text-[var(--camp-blue-text)]">
                {currencyCode}
              </span>
            </div>
            <div className="thinkway-aurora-doc-row">
              <span className="dk">Payment terms</span>
              <span className="dv">{io.billing_terms || "Not set"}</span>
            </div>
            <div className="thinkway-aurora-doc-row">
              <span className="dk">Recipients</span>
              <span className="dv">
                {recipients.filter(recipient => recipient.email.trim()).map(recipient => recipient.email).join(", ") || "Not set"}
              </span>
            </div>
          </div>
          <div className="thinkway-aurora-doc-panel">
            <div className="eyebrow">Billing milestones</div>
            {milestones.length ? milestones.map((milestone, index) => <div className="thinkway-aurora-doc-row" key={milestone.id ?? index}>
              <span className="dk">{milestone.label}</span><span className="dv">{milestone.percent}% · {milestone.dueTrigger.replaceAll("_", " ")}</span>
            </div>) : <p className="wr-body-empty-note">No billing milestones set. Use the milestone editor below to configure them.</p>}
            <div className="thinkway-aurora-doc-row">
              <span className="dk">Approved at</span>
              <span className="dv">
                {io.approved_at
                  ? new Date(io.approved_at).toLocaleDateString()
                  : "—"}
              </span>
            </div>
            <div className="thinkway-aurora-doc-row">
              <span className="dk">Versions</span>
              <span className="dv">{String(versions.length || 1)}</span>
            </div>
          </div>
          <div className="thinkway-aurora-doc-panel">
            <div className="eyebrow">Document & version history</div>
            <div className="thinkway-aurora-doc-row"><span className="dk">CIO number</span><span className="dv">{formatDocumentNumberForDisplay(io.document_number) ?? "—"}</span></div>
            <div className="thinkway-aurora-doc-row"><span className="dk">Brand</span><span className="dv">{io.brand_name ?? "—"}</span></div>
            <div className="thinkway-aurora-doc-row"><span className="dk">PDF</span><span className="dv">{io.generated_pdf_url || io.document_generated_at ? "Attached" : "Not generated"}</span></div>
            {(versions.length ? versions : [io]).map(version => <div className="thinkway-aurora-doc-row" key={version.id}>
              <span className="dk">{formatDocumentNumberForDisplay(version.document_number) ?? "Draft"}</span><span className="dv">{version.status.replaceAll("_", " ")}</span>
            </div>)}
            <div className="thinkway-aurora-doc-row">
              <span className="dk">Last recipient</span>
              <span className="dv">
                {latestSend?.recipient_email ??
                  recipients.find((r) => r.email.trim())?.email ??
                  "—"}
              </span>
            </div>
            <div className="thinkway-aurora-doc-row">
              <span className="dk">History</span>
              <span className="dv">{sendHistory.length} sends</span>
            </div>
          </div>
        </div>
      }
      registerLabel="Document workspace"
      registerCount={1}
      registerStorageKey={`client-io-${campaignId}`}
      forceRegisterOpen={Boolean(forceOpenRegister)}
    >
      <ClientIoForm
        key={io.id}
        row={io}
        recipients={recipients}
        sendHistory={sendHistory}
        senderName={senderName}
        clientDefaultTermsText={io.client_io_terms_text}
        brandName={io.brand_name}
        currencyCode={currencyCode}
        campaignStartDate={campaignStartDate}
        campaignEndDate={campaignEndDate}
        assignments={assignments}
        versions={versions}
        milestones={milestones}
      />
    </CampaignWorkspaceFrame>
  );
}
