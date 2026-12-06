import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CampaignWorkspaceGuidance } from "@/features/campaigns/lifecycle/components/campaign-workspace-guidance";
import { CampaignVendorIoLifecycleBanner } from "@/features/campaigns/lifecycle/components/campaign-vendor-io-lifecycle-banner";
import type { VendorIoRow } from "@/features/io/types";

import {
  buildWorkspaceGuidance,
  deriveLifecycleForTest,
} from "@/features/campaigns/lifecycle/campaign-lifecycle-orchestrator";
import type { CampaignProcessSignals } from "@/features/campaigns/lifecycle/campaign-process-presentation";

function base(overrides: Partial<CampaignProcessSignals> = {}): CampaignProcessSignals {
  return {
    status: "active",
    lineCount: 0,
    hasClientIo: false,
    clientIoStatus: null,
    vendorIoCount: 0,
    approvedVendorIoCount: 0,
    sentVendorIoCount: 0,
    deliverableCount: 0,
    uploadedDeliverableCount: 0,
    overdueDeliverableCount: 0,
    activePerformance: false,
    publicationCount: 0,
    invoiceCount: 0,
    billingOutstanding: 0,
    fullyInvoiced: false,
    blockerCount: 0,
    poExceeded: false,
    ...overrides,
  };
}

describe("campaign lifecycle orchestrator", () => {
  it("consolidates navigation reminders but preserves warnings and contextual actions", () => {
    const lifecycle = deriveLifecycleForTest(base({ lineCount: 2, hasClientIo: true, clientIoStatus: "under_client_review" }));
    const warning = buildWorkspaceGuidance(lifecycle, "vendor-io");
    const render = (guidance: typeof warning, action?: React.ReactNode) => renderToStaticMarkup(createElement(CampaignWorkspaceGuidance, {
      guidance, decisionCenterVisible: true, action,
    }));
    assert.match(render(warning), /commercial risk/);
    const reminder = { ...warning, isNavigationReminder: true };
    assert.equal(render(reminder), "");
    assert.match(render(reminder, createElement("button", null, "Accept selected IOs")), /Accept selected IOs/);
    assert.match(render({ ...reminder, isLocked: true }), /Locked/);
  });

  it("preserves manual deliveries while Client IO approval is pending", () => {
    const lifecycle = deriveLifecycleForTest(base({ lineCount: 32, hasClientIo: true, clientIoStatus: "under_client_review", vendorIoCount: 32 }));
    const rows = Array.from({ length: 32 }, (_, index) => ({
      id: String(index), status: "sent", delivery_method: "manual",
      delivery_status: "completed", document_generated_at: "2026-09-25",
    })) as VendorIoRow[];
    const markup = renderToStaticMarkup(createElement(CampaignVendorIoLifecycleBanner, { lifecycle, rows }));
    assert.match(markup, /Delivered<\/span><strong>32<\/strong>/);
    assert.match(markup, /Creator approvals<\/span><strong>0<\/strong>/);
    assert.doesNotMatch(markup, /Client approval pending|is-attention/);
  });

  it("explains a Client IO revision without calling delivered Vendor IOs drafts", () => {
    const lifecycle = deriveLifecycleForTest(base({ lineCount: 32, hasClientIo: true, clientIoStatus: "under_client_review", vendorIoCount: 32 }));
    const clientIssue = lifecycle.decisionCenter.blockers.find((item) => item.objectKind === "client_io")!;
    assert.ok(clientIssue);
    clientIssue.waitingLabel = "Major change impact";
    clientIssue.objectRef = "CIO-2026-0004";
    const guidance = buildWorkspaceGuidance(lifecycle, "vendor-io");
    assert.match(guidance.whatHappened, /CIO-2026-0004 needs revision/);
    assert.match(guidance.currentSituation, /regenerate it/);
    assert.match(guidance.currentSituation, /deliveries remain recorded/);
    assert.equal(guidance.isLocked, false);
  });

  it("shows Assignments with a Finance-owned PO warning before IO generation", () => {
    const lifecycle = deriveLifecycleForTest(base({
      lineCount: 7,
      deliverableCount: 7,
      hasClientIo: true,
      clientIoStatus: "draft",
      poExceeded: true,
    }));
    assert.equal(lifecycle.businessStageId, "lines");
    assert.equal(lifecycle.businessStageLabel, "Assignments");
    assert.equal(lifecycle.nextActionTab, "billing");
    assert.equal(lifecycle.nextAction, "Review PO Limit");
  });

  it("keeps invoicing available during Performance without moving the campaign stage", () => {
    const lifecycle = deriveLifecycleForTest(base({
      lineCount: 2,
      hasClientIo: true,
      clientIoStatus: "approved",
      vendorIoCount: 2,
      approvedVendorIoCount: 2,
      deliverableCount: 2,
      uploadedDeliverableCount: 2,
      publicationCount: 2,
      activePerformance: true,
    }));
    const stageBefore = lifecycle.businessStageId;
    assert.equal(stageBefore, "publications");
    const guidance = buildWorkspaceGuidance(lifecycle, "billing");
    assert.equal(guidance.isLocked, false);
    assert.equal(guidance.outOfBand, false);
    assert.equal(guidance.unlockHint, null);
    assert.equal(renderToStaticMarkup(createElement(CampaignWorkspaceGuidance, {
      guidance,
      onContinue: () => {},
    })), "");
    assert.equal(lifecycle.businessStageId, stageBefore);
  });

  it("maps waiting client cue to Waiting Client business state", () => {
    const lifecycle = deriveLifecycleForTest(
      base({
        lineCount: 2,
        hasClientIo: true,
        clientIoStatus: "under_client_review",
      })
    );
    assert.equal(lifecycle.businessStageId, "client-io");
    assert.equal(lifecycle.businessState, "waiting");
    assert.equal(lifecycle.businessStateLabel, "Waiting Client");
    assert.ok(lifecycle.missing.some((item) => /client approval/i.test(item)));
    assert.equal(lifecycle.blockers.length, 0);
    assert.ok(lifecycle.requirements.some((item) => item.id === "cio_approved" && !item.met));
    assert.equal(lifecycle.owner, "Commercial");
    assert.equal(lifecycle.policy.enforcement, "soft");
    assert.equal(lifecycle.policy.mandatory, true);
  });

  it("uses Needs Attention instead of Blocked when enforcement is soft", () => {
    const lifecycle = deriveLifecycleForTest(
      base({
        lineCount: 2,
        hasClientIo: true,
        clientIoStatus: "rejected",
        blockerCount: 1,
      })
    );
    assert.equal(lifecycle.businessState, "needs_attention");
    assert.equal(lifecycle.businessStateLabel, "Needs Attention");
    assert.equal(lifecycle.blockers.length, 0);
    assert.ok(lifecycle.reason.length > 0);
    assert.ok(lifecycle.nextAction.length > 0);
  });

  it("builds dimensional health and readiness", () => {
    const lifecycle = deriveLifecycleForTest(
      base({
        lineCount: 2,
        hasClientIo: true,
        clientIoStatus: "approved",
        vendorIoCount: 1,
        approvedVendorIoCount: 1,
        sentVendorIoCount: 1,
      })
    );
    assert.ok(lifecycle.health.some((slice) => slice.id === "commercial"));
    assert.ok(lifecycle.health.some((slice) => slice.id === "operations"));
    assert.ok(lifecycle.health.some((slice) => slice.id === "performance"));
    assert.ok(lifecycle.health.some((slice) => slice.id === "finance"));
    assert.ok(lifecycle.readiness.some((item) => item.id === "assignments"));
    assert.ok(lifecycle.timeline.some((event) => event.id === "created"));
  });

  it("STAB-032: Campaign Closed stays Upcoming until invoices are settled", () => {
    const unpaid = deriveLifecycleForTest(
      base({
        status: "completed",
        lineCount: 2,
        hasClientIo: true,
        clientIoStatus: "approved",
        vendorIoCount: 1,
        approvedVendorIoCount: 1,
        invoiceCount: 1,
        billingOutstanding: 760000,
        fullyInvoiced: true,
      })
    );
    const closedUnpaid = unpaid.timeline.find((e) => e.id === "campaign_closed");
    const paidUnpaid = unpaid.timeline.find((e) => e.id === "invoice_paid");
    assert.equal(closedUnpaid?.occurred, false);
    assert.equal(paidUnpaid?.occurred, false);

    const settled = deriveLifecycleForTest(
      base({
        status: "completed",
        lineCount: 2,
        hasClientIo: true,
        clientIoStatus: "approved",
        vendorIoCount: 1,
        approvedVendorIoCount: 1,
        invoiceCount: 1,
        billingOutstanding: 0,
        fullyInvoiced: true,
      })
    );
    assert.equal(
      settled.timeline.find((e) => e.id === "invoice_paid")?.occurred,
      true
    );
    assert.equal(
      settled.timeline.find((e) => e.id === "campaign_closed")?.occurred,
      true
    );
  });

  it("STAB-035: Invoice Paid stays Upcoming while unbilled lines remain", () => {
    const partial = deriveLifecycleForTest(
      base({
        status: "active",
        lineCount: 10,
        hasClientIo: true,
        clientIoStatus: "approved",
        vendorIoCount: 10,
        approvedVendorIoCount: 10,
        invoiceCount: 1,
        billingOutstanding: 0,
        fullyInvoiced: false,
        publicationCount: 1,
        activePerformance: true,
        uploadedDeliverableCount: 10,
        deliverableCount: 10,
      })
    );
    assert.equal(
      partial.timeline.find((e) => e.id === "invoice_paid")?.occurred,
      false
    );
    assert.equal(
      partial.timeline.find((e) => e.id === "campaign_closed")?.occurred,
      false
    );
    assert.equal(
      partial.timeline.find((e) => e.id === "invoice_generated")?.occurred,
      true
    );
  });

  it("keeps Finance available while explaining Performance prerequisites", () => {
    const lifecycle = deriveLifecycleForTest(base({ lineCount: 0 }));
    const finance = buildWorkspaceGuidance(lifecycle, "billing");
    assert.equal(finance.whatHappened, "");
    assert.equal(finance.isLocked, false);
    assert.equal(finance.businessStageLabel, lifecycle.businessStageLabel);
    assert.equal(finance.outOfBand, false);
    assert.equal(finance.unlockHint, null);

    const performance = buildWorkspaceGuidance(lifecycle, "publications");
    assert.match(performance.whatHappened, /Performance is available/i);
    assert.equal(performance.outOfBand, true);
  });

  it("explains Vendor IO while waiting on Client IO with object precision", () => {
    const lifecycle = deriveLifecycleForTest(
      base({
        lineCount: 2,
        hasClientIo: true,
        clientIoStatus: "under_client_review",
      })
    );
    const guidance = buildWorkspaceGuidance(lifecycle, "vendor-io");
    // STAB-011: with 0 Vendor IOs, do not claim drafts are ready.
    assert.match(guidance.whatHappened, /Client approval pending/i);
    assert.ok(!/drafts are ready/i.test(guidance.whatHappened));
    assert.match(guidance.currentSituation, /commercial risk/i);
    assert.equal(guidance.isLocked, false);
    assert.match(renderToStaticMarkup(createElement(CampaignWorkspaceGuidance, { guidance })), /Follow-up/);
    assert.match(guidance.nextAction, /Client IO/i);
    assert.equal(guidance.businessStageLabel, "Client IO");
    assert.ok(lifecycle.decisionCenter.blockers.length > 0);
    assert.equal(lifecycle.decisionCenter.primaryActionTab, "client-io");
    assert.notEqual(
      lifecycle.decisionCenter.primaryAction.toLowerCase(),
      "resolve blockers"
    );
  });

  it("keeps pending approval advisory when Vendor IO records exist", () => {
    const lifecycle = deriveLifecycleForTest(
      base({
        lineCount: 2,
        hasClientIo: true,
        clientIoStatus: "under_client_review",
        vendorIoCount: 2,
        sentVendorIoCount: 0,
        approvedVendorIoCount: 0,
      })
    );
    assert.equal(lifecycle.vendorIoCount, 2);
    const guidance = buildWorkspaceGuidance(lifecycle, "vendor-io");
    assert.match(guidance.whatHappened, /Client approval pending/i);
    assert.match(guidance.currentSituation, /commercial risk/i);
  });

  it("keeps operational workspaces available during client review", () => {
    const lifecycle = deriveLifecycleForTest(base({ lineCount: 2, hasClientIo: true, clientIoStatus: "under_client_review" }));
    for (const tab of ["vendor-io", "deliverables", "publications"] as const) {
      const guidance = buildWorkspaceGuidance(lifecycle, tab);
      assert.equal(guidance.isLocked, false);
      assert.equal(guidance.outOfBand, true);
      const markup = renderToStaticMarkup(createElement(CampaignWorkspaceGuidance, { guidance }));
      assert.doesNotMatch(markup, /Locked|disabled|unlock after/i);
    }
    assert.equal(lifecycle.businessStageId, "client-io");
    assert.notEqual(lifecycle.processCue.stageSignals["client-io"], "completed");
  });

  it("does not lock Vendor IO after Client IO is approved (TW-2026-0005 contradiction)", () => {
    const lifecycle = deriveLifecycleForTest(
      base({
        lineCount: 5,
        hasClientIo: true,
        clientIoStatus: "approved",
        vendorIoCount: 5,
        approvedVendorIoCount: 0,
        sentVendorIoCount: 5,
        deliverableCount: 8,
        blockerCount: 1,
      })
    );
    assert.notEqual(lifecycle.businessStageId, "client-io");
    assert.notEqual(lifecycle.businessState, "blocked");
    assert.equal(lifecycle.processCue.stageSignals["client-io"], "completed");
    assert.equal(lifecycle.decisionCenter.narrative.progressionAllowed, true);

    const guidance = buildWorkspaceGuidance(lifecycle, "vendor-io");
    // May be out-of-band vs Deliverables stage, but must NOT invent a Client IO send lock.
    assert.ok(!/Sending is disabled until/i.test(guidance.currentSituation ?? ""));
    assert.ok(!/Client IO is approved/i.test(guidance.unlockHint ?? ""));
  });

  it("keeps delivered Vendor IOs as follow-up during Performance until accepted", () => {
    const signals = base({
      lineCount: 5,
      hasClientIo: true,
      clientIoStatus: "approved",
      vendorIoCount: 5,
      sentVendorIoCount: 5,
      approvedVendorIoCount: 0,
      deliverableCount: 55,
      activePerformance: true,
      publicationCount: 8,
    });
    const pending = deriveLifecycleForTest(signals);
    const guidance = buildWorkspaceGuidance(pending, "vendor-io");
    assert.equal(pending.businessStageId, "publications");
    assert.equal(guidance.outOfBand, true);
    assert.equal(guidance.isLocked, false);
    assert.equal(pending.decisionCenter.narrative.progressionAllowed, true);
    assert.match(guidance.currentSituation, /5 acknowledgements pending/);
    assert.doesNotMatch(guidance.currentSituation, /Vendor IO 5 Vendor IOs/);
    assert.equal(pending.processCue.stageSignals["vendor-io"], "waiting_vendor");
    const markup = renderToStaticMarkup(createElement(CampaignWorkspaceGuidance, { guidance }));
    assert.match(markup, /Follow-up/);
    assert.doesNotMatch(markup, /Locked|is-locked/);

    const accepted = deriveLifecycleForTest({ ...signals, approvedVendorIoCount: 5 });
    assert.equal(accepted.businessStageId, "publications");
    assert.equal(accepted.processCue.stageSignals["vendor-io"], "completed");
    assert.equal(accepted.decisionCenter.blockers.some((item) => item.objectKind === "vendor_io"), false);
    assert.equal(buildWorkspaceGuidance(accepted, "vendor-io").isLocked, false);
    assert.equal(renderToStaticMarkup(createElement(CampaignWorkspaceGuidance, {
      guidance: buildWorkspaceGuidance(accepted, "vendor-io"),
    })), "");
  });

  it("STAB-018: Assignments Completed is not Done merely because lines exist", () => {
    const early = deriveLifecycleForTest(
      base({
        lineCount: 10,
        hasClientIo: true,
        clientIoStatus: "draft",
        vendorIoCount: 0,
        deliverableCount: 16,
      })
    );
    const created = early.timeline.find((e) => e.id === "assignments_created");
    const completed = early.timeline.find((e) => e.id === "assignments_completed");
    assert.equal(created?.occurred, true);
    assert.equal(completed?.occurred, false);

    const afterVendors = deriveLifecycleForTest(
      base({
        lineCount: 10,
        hasClientIo: true,
        clientIoStatus: "approved",
        vendorIoCount: 10,
        approvedVendorIoCount: 10,
      })
    );
    assert.equal(
      afterVendors.timeline.find((e) => e.id === "assignments_completed")?.occurred,
      true
    );
  });

  it("STAB-019: Deliverables Uploaded is not Done from planned assignment units", () => {
    const plannedOnly = deriveLifecycleForTest(
      base({
        lineCount: 10,
        hasClientIo: true,
        clientIoStatus: "draft",
        deliverableCount: 16,
        uploadedDeliverableCount: 0,
      })
    );
    assert.equal(
      plannedOnly.timeline.find((e) => e.id === "deliverables_uploaded")?.occurred,
      false
    );

    const uploaded = deriveLifecycleForTest(
      base({
        lineCount: 10,
        hasClientIo: true,
        clientIoStatus: "approved",
        vendorIoCount: 10,
        approvedVendorIoCount: 10,
        deliverableCount: 16,
        uploadedDeliverableCount: 3,
      })
    );
    assert.equal(
      uploaded.timeline.find((e) => e.id === "deliverables_uploaded")?.occurred,
      true
    );
    // STAB-028: Posted/upload evidence alone must not mark Publication Live.
    assert.equal(
      uploaded.timeline.find((e) => e.id === "publication_live")?.occurred,
      false
    );

    const live = deriveLifecycleForTest(
      base({
        lineCount: 10,
        hasClientIo: true,
        clientIoStatus: "approved",
        vendorIoCount: 10,
        approvedVendorIoCount: 10,
        deliverableCount: 16,
        uploadedDeliverableCount: 3,
        publicationCount: 1,
        activePerformance: true,
      })
    );
    assert.equal(live.timeline.find((e) => e.id === "publication_live")?.occurred, true);
  });
});
