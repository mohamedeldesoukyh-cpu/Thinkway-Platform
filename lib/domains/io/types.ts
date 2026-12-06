import type { CreatorRegistration } from '@/lib/vendors/creator-registration';
export type ClientIoStatus =
  | "draft"
  | "generated"
  | "sent"
  | "under_client_review"
  | "approved"
  | "rejected"
  | "cancelled"
  | "revision_required";
export type VendorIoStatus =
  | "draft"
  | "generated"
  | "sent"
  | "approved"
  | "rejected"
  | "revision_required"
  | "cancelled";

export type ClientIoSendRecipient = {
  id: string;
  label: string;
  email: string;
};

export type ClientIoSendHistoryEntry = {
  id: string;
  recipient_email: string | null;
  recipient_name: string | null;
  sender_email: string | null;
  subject: string | null;
  delivery_status: string | null;
  delivery_error: string | null;
  sent_at: string | null;
  created_at: string;
  sent_by_name: string | null;
  send_batch_id: string | null;
  email_html: string | null;
  email_text: string | null;
  sent_by_display_name: string | null;
};

export type ClientIoRow = {
  id: string;
  document_number: string | null;
  campaign_header_id: string;
  campaign_name: string;
  campaign_document_number: string;
  client_id: string;
  client_name: string;
  status: ClientIoStatus;
  terms_html: string | null;
  terms_text: string | null;
  billing_terms: string | null;
  attachment_url: string | null;
  generated_html_url: string | null;
  generated_pdf_url: string | null;
  document_generated_at: string | null;
  sent_at: string | null;
  approved_at: string | null;
  approved_by_name: string | null;
  brand_name: string | null;
  client_io_terms_text: string | null;
  recipients_configured?: boolean;
  send_recipients: Array<{ name: string; email: string; role?: "to" | "cc" | "bcc"; documentRole?: "main" | "other" }>;
  /** Release 2.2 — Assignments included in composition (`campaign_lines.id`). */
  selected_assignment_ids: string[];
  generated_total?: { amount: number; currency: string; assignmentCount: number } | null;
  /** Release 2.2.B — 0 = original; 1+ = /A{n}. */
  revision_number: number;
  is_superseded: boolean;
  root_client_io_id: string | null;
  replaces_client_io_id: string | null;
  lifecycle_reason_code?: string | null;
  lifecycle_reason_detail?: string | null;
  lifecycle_changed_at?: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Lightweight amendment history row for tip UI. */
export type ClientIoVersionSummary = {
  id: string;
  document_number: string | null;
  revision_number: number;
  status: ClientIoStatus;
  is_superseded: boolean;
  created_at: string;
  document_generated_at: string | null;
  approved_at: string | null;
};

export type VendorIoRow = {
  publishing_dates?: import('@/lib/io/vendor-io-dates').IoPublishingDate[];
  supplier_invoice_dates?: string[];
  optional_details_missing?: string[];
  required_details_missing?: string[];
    manual_acceptance_undo_eligible?: boolean;
  id: string;
  document_number: string | null;
  assignment_id: string;
  campaign_header_id: string;
  campaign_name: string;
  campaign_document_number: string;
  assignment_document_number: string | null;
  influencer_id: string;
  influencer_name: string;
  /** Vendor contact email when present — drives Send by Email vs Mark as Delivered Manually. */
  influencer_email: string | null;
  creator_registration?: CreatorRegistration;
  creator_avatar_url: string | null;
  /** Influencer default Vendor IO terms JSON (null = platform default). */
  vendor_io_terms_text: string | null;
  /** Structured types across all assignment lines covered by this IO. */
  deliverable_types?: string[];
  amount: number;
  currency_code: string;
  status: VendorIoStatus;
  /** Delivery channel — independent of workflow status. */
  delivery_method: "email" | "manual" | null;
  delivery_status: "sent" | "failed" | "completed" | null;
  delivery_error: string | null;
  delivered_at: string | null;
  /** Actual recipient email, or "Manual" for manual delivery. */
  delivery_recipient: string | null;
  ungenerate_eligible: boolean;
  ungenerate_ineligible_reason: string | null;
  terms_html: string | null;
  terms_text: string | null;
  usage_rights: string | null;
  boosting_terms?: string | null;
  automatic_boosting_terms?: string;
  /** IO-only override; null inherits the CRM country. */
  compliance_country_code?: "AE" | "EG" | null;
  creator_country_code?: string | null;
  exclusivity: string | null;
  attachment_url: string | null;
  generated_html_url: string | null;
  generated_pdf_url: string | null;
  document_generated_at: string | null;
  sent_at: string | null;
  approved_at: string | null;
  approved_by_name: string | null;
  rejection_reason: string | null;
  /** Tip superseded by a newer revision — history only. */
  is_superseded?: boolean;
  /** Enterprise Document Lifecycle reason code (e.g. creator_price_changed). */
  lifecycle_reason_code?: string | null;
  lifecycle_reason_detail?: string | null;
  lifecycle_changed_at?: string | null;
  vendor_payment_terms: string | null;
  vendor_payment_terms_label: string;
  special_payment_terms: string | null;
  effective_payment_terms_label: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type IoSearchFilters = {
  q?: string;
  status?: string;
  clientId?: string;
};
