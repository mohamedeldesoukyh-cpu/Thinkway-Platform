/**
 * Commercial CRM completeness — reuses influencer + document + bank signals.
 * Writes scores into creator_crm_profiles when writers/path updates run.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { hasCreatorManagementAgency } from "@/lib/vendors/creator-registration";
import type { Database } from "@/types/database";

type Supabase = SupabaseClient<Database>;

export type CompletenessDimension =
  | "identity"
  | "commercial"
  | "legal"
  | "finance"
  | "client_compliance";

export type CompletenessMissingItem = {
  code: string;
  label: string;
  dimension: CompletenessDimension;
};

export type CompletenessBreakdown = {
  overall: number;
  dimensions: Record<CompletenessDimension, number>;
  missing: CompletenessMissingItem[];
};

type InfluencerSignals = {
  display_name: string | null;
  email: string | null;
  phone: string | null;
  country_code: string | null;
  legal_name: string | null;
  rate_card: Record<string, unknown> | null;
  payment_details: Record<string, unknown> | null;
  payment_terms: string | null;
  vat_registered: boolean | null;
  tax_registration_number: string | null;
  contract_status: string | null;
  preferred_currency?: string | null;
  metadata?: Record<string, unknown> | null;
  management_agency?: string | null;
  country_codes?: string[] | null;
};

function scoreDimension(
  present: number,
  total: number
): number {
  if (total <= 0) return 100;
  return Math.round((present / total) * 100);
}

function hasRate(rateCard: Record<string, unknown> | null): boolean {
  if (!rateCard) return false;
  const base = rateCard.base_rate ?? rateCard.amount;
  return base != null && String(base).trim() !== "";
}

function hasBank(details: Record<string, unknown> | null): boolean {
  if (!details) return false;
  const iban = details.iban ?? details.IBAN;
  const account = details.account_number ?? details.accountNumber;
  const bank = details.bank_name ?? details.bankName;
  return Boolean(
    (typeof iban === "string" && iban.trim()) ||
      (typeof account === "string" && account.trim()) ||
      (typeof bank === "string" && bank.trim())
  );
}

export function computeCompletenessBreakdown(input: {
  influencer: InfluencerSignals;
  platformCount: number;
  documentTypes: string[];
  bankAccountCount?: number;
  verifiedDefaultBank?: boolean;
  clientRequiredDocTypes?: string[];
}): CompletenessBreakdown {
  const missing: CompletenessMissingItem[] = [];
  const docs = new Set(input.documentTypes);

  const meta = input.influencer.metadata ?? {};
  const text = (key: string) => typeof meta[key] === "string" && Boolean((meta[key] as string).trim());
  const managed = hasCreatorManagementAgency(input.influencer);
  // Identity
  const identityChecks: Array<[boolean, CompletenessMissingItem]> = [
    [
      Boolean(input.influencer.display_name?.trim()),
      { code: "display_name", label: "Display name", dimension: "identity" },
    ],
    [
      managed ? text("agency_email") || text("agency_phone") : Boolean(input.influencer.email?.trim() || input.influencer.phone?.trim()),
      { code: managed ? "agency_contact" : "contact", label: managed ? "Company email or phone" : "Email or phone", dimension: "identity" },
    ],
    [
      Boolean(input.influencer.country_code?.trim() || input.influencer.country_codes?.some(c => c.trim())),
      { code: "country", label: "Country", dimension: "identity" },
    ],
    [
      input.platformCount > 0,
      { code: "platform", label: "Platform account", dimension: "identity" },
    ],
  ];
  let identityPresent = 0;
  for (const [ok, item] of identityChecks) {
    if (ok) identityPresent += 1;
    else missing.push(item);
  }

  // Commercial
  const commercialChecks: Array<[boolean, CompletenessMissingItem]> = [
    [
      hasRate(input.influencer.rate_card),
      { code: "rates", label: "Rates", dimension: "commercial" },
    ],
    [
      Boolean(input.influencer.payment_terms?.trim()),
      {
        code: "payment_terms",
        label: "Payment terms",
        dimension: "commercial",
      },
    ],
  ];
  let commercialPresent = 0;
  for (const [ok, item] of commercialChecks) {
    if (ok) commercialPresent += 1;
    else missing.push(item);
  }

  // Saved registration data and supporting documents are separate signals.
  // Company fields are assessed separately; personal data is never overwritten.
  const trade = managed || meta.legal_document_type === "trade_license" || (!meta.legal_document_type && text("trade_license"));
  const identityDocument = trade
    ? managed ? docs.has('agency_trade_license') : docs.has('trade_license') || docs.has('trade_licence')
    : docs.has('national_id') || docs.has('passport');
  const legalChecks: Array<[boolean, string, string]> = [
    [identityDocument, trade ? 'trade_license' : 'national_id', trade ? 'Trade license document' : 'ID or passport document'],
    [managed ? text('agency_registration_number') : trade ? text('trade_license') : text('national_id_number') || text('national_id'), managed ? 'agency_registration' : 'legal_registration', managed ? 'Company registration number' : 'Legal registration number'],
    [managed ? text('agency_address') : text('legal_address_line1') || text('address'), managed ? 'agency_address' : 'legal_address', managed ? 'Company registered address' : 'Registered address'],
    [docs.has('signed_contract'), 'signed_contract', 'Contract'],
    [managed ? docs.has('agency_tax_card') : docs.has('tax_document') || docs.has('tax_card'), 'tax_document', managed ? 'Company tax card' : 'Tax certificate or tax card'],
  ];
  if (input.influencer.vat_registered) {
    legalChecks.push([managed ? text('agency_vat_number') || text('agency_tax_number') : Boolean(input.influencer.tax_registration_number?.trim()) || text('tax_id') || text('vat_number'), 'vat_number', 'VAT / tax number']);
  }
  let legalPresent = 0;
  for (const [ok, code, label] of legalChecks) {
    if (ok) legalPresent += 1;
    else missing.push({ code, label, dimension: 'legal' });
  }

  // Finance
  const bankOk =
    (input.bankAccountCount ?? 0) > 0 ||
    hasBank(input.influencer.payment_details);
  const verifiedOk =
    input.verifiedDefaultBank === undefined
      ? bankOk
      : Boolean(input.verifiedDefaultBank);
  const financeChecks: Array<[boolean, CompletenessMissingItem]> = [
    [
      bankOk,
      { code: "bank", label: "Bank account", dimension: "finance" },
    ],
    [
      verifiedOk,
      {
        code: "bank_verified",
        label: "Verified default bank",
        dimension: "finance",
      },
    ],
    [
      docs.has("bank_letter") || bankOk,
      {
        code: "bank_letter",
        label: "Bank letter",
        dimension: "finance",
      },
    ],
  ];
  let financePresent = 0;
  for (const [ok, item] of financeChecks) {
    if (ok) financePresent += 1;
    else missing.push(item);
  }

  // Client compliance (optional required docs)
  const required = input.clientRequiredDocTypes ?? [];
  let compliancePresent = 0;
  let complianceTotal = required.length;
  if (complianceTotal === 0) {
    complianceTotal = 1;
    compliancePresent = 1;
  } else {
    for (const type of required) {
      if (docs.has(type)) compliancePresent += 1;
      else
        missing.push({
          code: `client_${type}`,
          label: `Client requires ${type.replace(/_/g, " ")}`,
          dimension: "client_compliance",
        });
    }
  }

  const dimensions: Record<CompletenessDimension, number> = {
    identity: scoreDimension(identityPresent, identityChecks.length),
    commercial: scoreDimension(commercialPresent, commercialChecks.length),
    legal: scoreDimension(
      legalPresent,
      legalChecks.length
    ),
    finance: scoreDimension(financePresent, financeChecks.length),
    client_compliance: scoreDimension(compliancePresent, complianceTotal),
  };

  const weights: Record<CompletenessDimension, number> = {
    identity: 0.25,
    commercial: 0.2,
    legal: 0.25,
    finance: 0.2,
    client_compliance: 0.1,
  };
  const overall = Math.round(
    (Object.keys(dimensions) as CompletenessDimension[]).reduce(
      (sum, key) => sum + dimensions[key] * weights[key],
      0
    )
  );

  return { overall, dimensions, missing };
}

export async function refreshCommercialCreatorCompleteness(
  supabase: Supabase,
  influencerId: string,
  clientRequiredDocTypes: string[] = []
): Promise<CompletenessBreakdown | null> {
  const [{ data: influencer }, { data: platforms }, { data: documents }] =
    await Promise.all([
      supabase
        .from("influencers")
        .select(
          "display_name, email, phone, country_code, legal_name, rate_card, payment_details, payment_terms, vat_registered, tax_registration_number, contract_status, metadata, management_agency, country_codes"
        )
        .eq("id", influencerId)
        .maybeSingle(),
      supabase
        .from("influencer_platform_accounts")
        .select("id")
        .eq("influencer_id", influencerId),
      supabase
        .from("influencer_documents")
        .select("document_type")
        .eq("influencer_id", influencerId),
    ]);

  if (!influencer) return null;

  let bankRows: Array<{
    id: string;
    is_default: boolean;
    is_verified: boolean;
  }> = [];
  try {
    const { data: banks, error: bankError } = await supabase
      .from("influencer_bank_accounts" as never)
      .select("id, is_default, is_verified")
      .eq("influencer_id", influencerId);
    if (!bankError && banks) {
      bankRows = banks as typeof bankRows;
    }
  } catch {
    bankRows = [];
  }

  const breakdown = computeCompletenessBreakdown({
    influencer: influencer as InfluencerSignals,
    platformCount: platforms?.length ?? 0,
    documentTypes: (documents ?? []).map((d) => d.document_type),
    bankAccountCount: bankRows.length,
    verifiedDefaultBank: bankRows.some((b) => b.is_default && b.is_verified),
    clientRequiredDocTypes,
  });

  await supabase
    .from("creator_crm_profiles")
    .update({
      completeness_score: breakdown.overall,
      completeness_missing: breakdown.missing,
      completeness_updated_at: new Date().toISOString(),
    } as never)
    .eq("influencer_id", influencerId);

  return breakdown;
}
