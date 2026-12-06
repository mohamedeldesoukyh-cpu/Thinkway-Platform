export type VendorIoRequirementTab = 'general' | 'terms' | 'activity';
type Destination = { tab: VendorIoRequirementTab; kind: 'profile'; field: string; profileTab: string }
  | { tab: VendorIoRequirementTab; kind: 'payment' | 'assignment' | 'document' | 'refresh' };

/** One destination map for table notices, drawer tabs and send feedback. */
export function vendorIoRequirementDestination(label: string, agency = false): Destination {
  const profile: Record<string, [string, string]> = {
    'Recipient email': agency ? ['agency_contact', 'contracts'] : ['contact', 'overview'],
    'Creator legal name': ['legal_name', 'overview'],
    'Creator phone': ['phone', 'overview'],
    'National ID / trade licence': ['legal_registration', 'contracts'],
    'Creator address': ['legal_address', 'contracts'],
    'Agency legal name': ['agency_name', 'contracts'],
    'Agency representative': ['agency_representative', 'contracts'],
    'Agency registration number': ['agency_registration', 'contracts'],
    'Agency phone': ['agency_phone', 'contracts'],
    'Agency address': ['agency_address', 'contracts'],
  };
  if (profile[label]) return { tab: 'general', kind: 'profile', field: profile[label][0], profileTab: profile[label][1] };
  if (label === 'Agreed payment terms') return { tab: 'terms', kind: 'payment' };
  if (['Deliverables and quantities', 'a valid amount and currency', 'creator and campaign details'].includes(label)) return { tab: 'general', kind: 'assignment' };
  if (label === 'the generated IO document') return { tab: 'activity', kind: 'document' };
  return { tab: 'general', kind: 'refresh' };
}
