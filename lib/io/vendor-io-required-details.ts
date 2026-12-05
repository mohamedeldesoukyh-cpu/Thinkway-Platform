import { creatorRegistration, creatorIoContact } from '@/lib/vendors/creator-registration';
import { hasValidVendorEmail } from './vendor-io-delivery';
import { vendorIoLegalName } from './vendor-io-legal-name';

export type IoCreatorDetails = {
  payment_details?: { beneficiary_name?: string | null } | null;
  legal_name?: string | null; email?: string | null; phone?: string | null;
  payment_terms?: string | null; metadata?: Record<string, unknown> | null;
  city?: string | null; country_code?: string | null; management_agency?: string | null;
};
export function missingVendorIoRequiredDetails(creator: IoCreatorDetails | null, specialTerms: string | null, deliverables: { quantity: number; deliverable_type: string }[]): string[] {
  if (!creator) return ['Creator details could not be verified'];
  const missing: string[] = [];
  const registration = creatorRegistration(creator);
  const has = (value: unknown) => typeof value === 'string' && Boolean(value.trim());
  if (!hasValidVendorEmail(creatorIoContact(creator))) missing.push('Recipient email');
  if (registration.agency) {
    if (!has(registration.agency.name)) missing.push('Agency legal name');
    if (!has(registration.agency.contact)) missing.push('Agency representative');
  } else {
    if (!vendorIoLegalName(creator)) missing.push('Creator legal name');
  }
  if (!has(specialTerms) && !has(creator.payment_terms)) missing.push('Agreed payment terms');
  if (!deliverables.length || deliverables.some(d => !has(d.deliverable_type) || !(Number(d.quantity) > 0))) missing.push('Deliverables and quantities');
  return missing;
}

export function optionalVendorIoDetails(creator: IoCreatorDetails | null): string[] {
  if (!creator) return [];
  const registration = creatorRegistration(creator);
  const missing: string[] = [];
  if (registration.agency) {
    if (!registration.agency.registrationNumber) missing.push('Agency registration number');
    if (!registration.agency.phone) missing.push('Agency phone');
    if (!registration.agency.address) missing.push('Agency address');
  } else {
    if (!registration.documentNumber) missing.push('National ID / trade licence');
    if (!creator.phone?.trim()) missing.push('Creator phone');
    const street = creator.metadata?.legal_address_line1 ?? creator.metadata?.address;
    if (typeof street !== 'string' || !street.trim()) missing.push('Creator address');
  }
  return missing;
}
