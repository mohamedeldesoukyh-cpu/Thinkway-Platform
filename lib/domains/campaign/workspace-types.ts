import type { AgencyOrDirect, CampaignStatus } from "@/types/database";
import type { PoHealth } from "@/lib/finance/po/calculations";
import type { PoStatus } from "@/lib/finance/po/status";
import type {
  CampaignLineAssignmentStatus,
  LineInfluencerAssignment,
  LinePaymentStatus,
  VendorPaymentStatus,
  WorkflowStage,
} from "@/lib/domains/campaign/types";
import type {
  ClientIoRow,
  ClientIoSendHistoryEntry,
  ClientIoVersionSummary,
  VendorIoRow,
  ClientIoSendRecipient,
} from "@/lib/domains/io/types";
import type { ClientIoMilestoneDraft } from "@/lib/io/client-io-milestones";

export type {
  CampaignLineAssignmentStatus,
  LinePaymentStatus,
  VendorPaymentStatus,
  WorkflowStage,
} from "@/lib/domains/campaign/types";

export type {
  CreatorBrowseFilters,
  CreatorBrowseResult,
  InfluencerAssignmentProfile,
  InfluencerSearchResult,
} from "@/lib/domains/creator/types";

export type { CampaignLineBillingStatus as LineBillingStatus } from "@/lib/domains/campaign/types";

export type GroupFormOption = {
  id: string;
  name: string;
  document_number: string;
};

export type ClientFormOption = {
  id: string;
  name: string;
  legal_name: string | null;
  group_id: string | null;
  document_number: string;
  client_category?: string | null;
  client_subcategory?: string | null;
};

export type BrandFormOption = {
  id: string;
  name: string;
  client_id: string;
  group_id: string | null;
  currency_code: string;
  group: { id: string; name: string } | null;
  client: {
    id: string;
    name: string;
    legal_name: string | null;
    agency_or_direct: AgencyOrDirect | null;
    client_category?: string | null;
    client_subcategory?: string | null;
  } | null;
  category: { id: string; name: string } | null;
  subcategory: { id: string; name: string } | null;
  vr_rate: { id: string; name: string; rate_percent: number } | null;
};

export type CampaignPoSummary = {
  po_number: string | null;
  po_currency: string | null;
  po_exchange_rate: number | null;
  po_amount_original: number;
  po_amount_campaign_currency: number;
  po_consumed_amount: number;
  po_remaining_amount: number;
  po_remaining_percent: number | null;
  po_status: PoStatus;
  po_expiry_date: string | null;
  po_override_approved: boolean;
  po_override_reason: string | null;
  fx_snapshot_at: string | null;
  health: PoHealth;
};

export type CampaignFinancialSummary = {
  revenue_share?: number;
  revenue_share_egp?: number;
  gp_before_revenue_share?: number;
  client_cost_before_agency_fees?: number;
  agency_fees?: number;
  /** Operational PO budget (po_amount_campaign_currency or legacy fallback). */
  budget: number;
  /** Invoice / view currency KPIs (converted from line entry currencies via FX). */
  revenue: number;
  cost: number;
  gp: number;
  margin_percent: number;
  /** Reporting-currency (EGP) totals — used for live CCY switching like quotations. */
  revenue_egp: number;
  cost_egp: number;
  gp_egp: number;
  fx_gain_loss?: number;
  fx_gain_loss_egp?: number;
  /** FX rate for workspace `currency_code` → EGP. */
  display_fx_rate_to_egp: number;
  /** Same as budget — operational PO total in campaign currency. */
  po_total: number;
  /** Operational PO remaining (po_remaining_amount or computed). */
  remaining_po: number;
  po_consumed: number;
  /** Consumption amount shown on PO banner (billable base). */
  po_banner_consumed: number;
  po_remaining_percent: number | null;
  po_status: PoStatus;
  po_health: PoHealth;
  po_exceeded: boolean;
  billing_outstanding: number;
  collected: number;
};

export type CreatorPlatformAccountSummary = {
  platform: string;
  handle: string;
  profile_url: string | null;
  follower_count: number | null;
  engagement_rate: number | null;
};

export type CampaignLineWorkspace = {
  free_for_client?: boolean;
  client_price_before_free?: { revenue: number; usage: number } | null;
  client_io_approved?: boolean;
  went_live_date?: string | null;
  id: string;
  document_number: string;
  name: string;
  /** Full Description (linked to quotation service description). */
  description: string | null;
  /** Per-creator usage period for Client IO (line metadata). */
  usage_period: string | null;
  status: CampaignStatus;
  assignment_status: CampaignLineAssignmentStatus;
  platform: string | null;
  influencer_id: string | null;
  influencer_name: string | null;
  creator_profile_image_url: string | null;
  influencer_avatar_url: string | null;
  creator_avatar_url: string | null;
  platform_summary: string | null;
  deliverable_count: number;
  influencer_count: number;
  campaign_influencer_id: string | null;
  vendor_payment_status: VendorPaymentStatus | null;
  revenue: number;
  cost: number;
  revenue_before_vat: number;
  usage_rights_amount: number;
  usage_rights_cost: number;
  agency_fee_percent: number;
  agency_fee_amount: number;
  revenue_vat_percent: number;
  revenue_vat_amount: number;
  revenue_after_vat: number;
  revenue_vat_exempt: boolean;
  fx_cost_revenue_cross_rate?: number | null;
  cost_fx_override?: string | null;
  revenue_fx_override?: string | null;
  cost_received: number;
  cost_received_currency: string;
  cost_before_vat: number;
  cost_vat_percent: number;
  cost_vat_amount: number;
  cost_after_vat: number;
  cost_vat_exempt: boolean;
  vat_locked: boolean;
  gp: number;
  margin_percent: number;
  po_amount: number;
  remaining_po: number;
  billing_status: import("@/lib/domains/campaign/types").CampaignLineBillingStatus;
  operational_status: import("@/lib/domains/campaign/types").CampaignLineOperationalStatus;
  vendor_io_id: string | null;
  /** Active (non-superseded) Vendor IO — null when pointer is orphan or superseded-only. */
  active_vendor_io_id?: string | null;
  vendor_io_reopen_eligible?: boolean;
  vendor_io_pending_regeneration?: boolean;
  vendor_io_reopen_reason?: string | null;
  vendor_io_document_number: string | null;
  revenue_locked: boolean;
  accounting_posted?: boolean;
  invoice_budget_editable?: boolean;
  commercial_client_locked?: boolean;
  commercial_cost_locked?: boolean;
  cost_locked: boolean;
  vendor_assignment_locked: boolean;
  /** Active after invoice ungenerate — allows commercial edits before regeneration. */
  finance_override_until: string | null;
  invoice_id: string | null;
  po_consumed: number;
  po_over_consumed: boolean;
  payment_status: LinePaymentStatus;
  currency_code: string;
  start_date: string | null;
  end_date: string | null;
  assignment: LineInfluencerAssignment | null;
  /** All platforms linked on the creator profile (influencer_platform_accounts). */
  creator_platform_accounts: CreatorPlatformAccountSummary[];
};

/** @deprecated Historical vendor rows — assignments are managed via campaign lines. */
export type CampaignVendorAssignment = {
  id: string;
  campaign_line_id: string | null;
  line_document_number: string | null;
  influencer_id: string;
  influencer_name: string;
  influencer_document_number: string;
  status: string;
  agreed_fee: number;
  currency: string;
  deliverable_count: number;
  vendor_payment_status: string | null;
  platforms: {
    platform: string;
    handle: string;
    profile_url: string | null;
    follower_count: number | null;
    engagement_rate: number | null;
  }[];
  invited_at: string | null;
  confirmed_at: string | null;
};

export type CampaignDeliverableRow = {
  id: string;
  document_number: string;
  deliverable_type: string;
  title: string;
  status: string;
  display_status: "pending" | "submitted" | "approved" | "rejected" | "posted";
  influencer_name: string;
  platform: string | null;
  due_date: string | null;
  submitted_at: string | null;
  approved_at: string | null;
  published_at: string | null;
  content_url: string | null;
  metrics: Record<string, unknown>;
};

export type CampaignInvoiceRow = {
  id: string;
  document_number: string;
  status: string;
  regeneration_status?: string | null;
  issue_date: string;
  due_date: string | null;
  total: number;
  amount_paid: number;
  outstanding: number;
  currency: string;
};

export type CampaignPaymentRow = {
  id: string;
  document_number: string;
  invoice_document_number: string;
  amount: number;
  currency: string;
  status: string;
  paid_at: string | null;
};

export type CampaignApprovalRow = {
  id: string;
  document_number: string;
  entity_type: string;
  title: string;
  status: string;
  assigned_to_name: string | null;
  due_at: string | null;
  decided_at: string | null;
  approved_by_name?: string | null;
  source_tab?: "client-io" | "vendor-io";
  source_id?: string;
  document_url?: string | null;
  attachment_url?: string | null;
  attachment_label?: "Signed copy" | "Attachment";
};

export type CampaignActivityItem = {
  id: string;
  action: string;
  entity_type: string;
  created_at: string;
  actor: { id: string; full_name: string | null; email: string } | null;
  summary: string;
};

export type CampaignWorkspace = {
  accounting_edit_locked?: boolean;
  currency_rates?: Record<string, number>;
  currency_custom_rates?: Record<string, number>;
  /** Source currency to campaign display currency, resolved directly from FX Rates. */
  currency_pair_rates?: Record<string, number>;
  id: string;
  document_number: string;
  name: string;
  description: string | null;
  brief: string | null;
  status: CampaignStatus;
  currency_code: string;
  start_date: string | null;
  end_date: string | null;
  /**
   * Campaign flight / CIO Target Market (ISO country code or label).
   * Independent of legal-entity country (e.g. client Egypt, market UAE).
   */
  target_market: string | null;
  platform: string | null;
  group: { id: string; name: string; document_number: string } | null;
  client: {
    id: string;
    name: string;
    document_number: string;
    legal_name: string | null;
  } | null;
  brand: {
    id: string;
    name: string;
    document_number: string;
    currency_code?: string | null;
  } | null;
  team: { id: string; name: string } | null;
  account_manager: {
    id: string;
    full_name: string | null;
    email: string;
  } | null;
  financials: CampaignFinancialSummary;
  po: CampaignPoSummary;
  workflow_stage: WorkflowStage;
  lines: CampaignLineWorkspace[];
  /** @deprecated Derived from line-linked campaign_influencers for historical records only. */
  vendors: CampaignVendorAssignment[];
  deliverables: CampaignDeliverableRow[];
  /**
   * Assignment-deliverable unit count (SSOT for operational explorer / timeline).
   * Legacy `deliverables` table may be empty while assignment units exist (STAB-015).
   */
  assignment_deliverable_count: number;
  /**
   * Posted/approved assignment post schedules (SSOT for Deliverables Uploaded).
   * Legacy `deliverables.display_status` alone stays empty when ops mark posts
   * posted in Assignments (STAB-027). Does not imply Publication Live (STAB-028).
   */
  assignment_uploaded_deliverable_count: number;
  /**
   * Rows in `campaign_publications` (SSOT for Publication Live / Performance).
   * Posted workflow status alone must not mark Publication Live Done (STAB-028).
   */
  publication_count: number;
  invoices: CampaignInvoiceRow[];
  payments: CampaignPaymentRow[];
  approvals: CampaignApprovalRow[];
  activity: CampaignActivityItem[];
  blockers: string[];
  client_io: ClientIoRow | null;
  client_io_versions: ClientIoVersionSummary[];
  client_io_milestones: ClientIoMilestoneDraft[];
  client_io_send_recipients: ClientIoSendRecipient[];
  client_io_send_history: ClientIoSendHistoryEntry[];
  client_io_sender_name: string | null;
  vendor_ios: VendorIoRow[];
  /**
   * Open Change Impact assessments for Decision Center feed.
   * Produced by Enterprise Change Impact Engine — not Document Lifecycle.
   */
  change_impact_signals?: Array<{
    assessmentId: string;
    severity: "critical" | "high" | "medium" | "low" | "info";
    severityLabel: "Critical" | "Major" | "Moderate" | "Minor" | "Informational";
    title: string;
    reason: string;
    impact: string;
    primaryAction: string;
    actionTab:
      | "vendor-io"
      | "client-io"
      | "lines"
      | "billing"
      | "overview"
      | "deliverables";
    objectKind: "vendor_io" | "client_io" | "campaign" | "assignment" | "creator";
    objectLabel: string;
    objectRef: string;
    recordId: string | null;
    responsibleOwner: "Operations" | "Commercial" | "Finance" | "Traffic" | "Executive";
    createdAt: string;
  }>;
  /** Linked Campaign Intelligence Object — SSOT for brief requirements. */
  campaign_intelligence: {
    profileId: string;
    title: string;
    status: string;
    requirementsSummary: string | null;
    searchUrl: string;
    libraryUrl: string;
  } | null;
  vat_context: {
    client_country_code: string | null;
    default_revenue_vat_percent: number;
  };
  /** Linked approved campaign plan object — optional for legacy campaigns. */
  campaign_object_id?: string | null;
  /** Source quotation snapshot — optional for legacy campaigns. */
  quotation_id?: string | null;
  /** Source shortlist — optional for campaigns not created from Discovery. */
  shortlist_id?: string | null;
};

export function formatMarginPercent(revenue: number, gp: number): number {
  if (revenue <= 0) {
    return 0;
  }
  return Math.round((gp / revenue) * 10000) / 100;
}

export function mapDeliverableDisplayStatus(
  status: string
): CampaignDeliverableRow["display_status"] {
  switch (status) {
    case "submitted":
    case "revision_requested":
      return "submitted";
    case "approved":
      return "approved";
    case "rejected":
      return "rejected";
    case "published":
      return "posted";
    default:
      return "pending";
  }
}

export function deriveWorkflowStage(input: {
  status: CampaignStatus;
  lines: Pick<CampaignLineWorkspace, "assignment_status">[];
  invoices: CampaignInvoiceRow[];
}): WorkflowStage {
  const { status, lines, invoices } = input;
  const inExecution = lines.some((l) =>
    [
      "assigned",
      "awaiting_content",
      "submitted",
      "approved",
      "scheduled",
      "posted",
      "verified",
    ].includes(l.assignment_status)
  );
  const openInvoices = invoices.filter(
    (i) =>
      !["paid", "void", "draft"].includes(i.status) && i.outstanding > 0
  );
  const allInvoicesPaid =
    invoices.length > 0 &&
    invoices.every(
      (i) => i.status === "paid" || i.outstanding <= 0
    );

  if (status === "completed" && allInvoicesPaid && invoices.length > 0) {
    return "closed";
  }
  if (openInvoices.length > 0 && ["completed", "active"].includes(status)) {
    return "invoicing";
  }
  if (status === "completed") {
    return "completed";
  }
  if (status === "active" || inExecution) {
    return "live";
  }
  if (lines.some((l) => l.assignment_status === "draft")) {
    return "planning";
  }
  return "planning";
}

export function deriveLinePaymentStatus(
  cost: number,
  vendorFeesOnLine: number
): LinePaymentStatus {
  if (vendorFeesOnLine <= 0) {
    return "pending";
  }
  if (cost >= vendorFeesOnLine) {
    return "paid";
  }
  if (cost > 0) {
    return "partial";
  }
  return "pending";
}
