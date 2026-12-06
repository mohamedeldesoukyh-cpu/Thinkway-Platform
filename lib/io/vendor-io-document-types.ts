import type { CreatorRegistration } from '@/lib/vendors/creator-registration';
export type VendorIoDeliverableRow = {
  platform: string;
  deliverableType: string;
  quantity: number;
  handle: string;
  scheduledDates: string;
  unitCost: number;
  totalCost: number;
};

import type { ClientIoTerm } from "@/lib/io/client-io-terms";

export type VendorIoDocumentData = {
  vendorIoId: string;
  documentNumber: string;
  revisionNumber: number;
  issuedAt: string;
  issuedCountry: string;
  currencyCode: string;
  status: string;
  amount: number;
  usageRights: string | null;
  boostingTerms?: string | null;
  exclusivity?: string | null;
  /** Resolved Section 8 terms (IO → vendor → platform). */
  terms: ClientIoTerm[];
  influencer: {
    id: string;
    displayName: string;
    legalName: string | null;
    email: string | null;
    phone: string | null;
    nationality: string | null;
    address: string | null;
    nationalId: string | null;
    registration?: CreatorRegistration;
    categories: string[];
    countryCode: string | null;
    languages: string[];
    paymentDetails: Record<string, unknown>;
  };
  campaign: {
    id: string;
    documentNumber: string;
    name: string;
    startDate: string | null;
    endDate: string | null;
    clientName: string;
    brandName: string;
    channels: string;
    usagePeriod: string | null;
  };
  influencerMetrics: {
    handle: string;
    platforms: string;
    followerCount: string;
    niche: string;
    audience: string;
    engagementRate: string;
  };
  deliverables: VendorIoDeliverableRow[];
  pricing: {
    contentCreationFee: number;
    usageRightsFee: number;
    vatAmount: number;
    vatPercent: number;
    totalDue: number;
  };
  assignmentLineNames: string[];
  assignmentDocumentNumbers: string[];
};
