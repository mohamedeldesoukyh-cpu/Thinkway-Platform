/** Use the saved beneficiary name only when the creator legal name is unset. */
export function vendorIoLegalName(creator: { legal_name?: string | null; payment_details?: Record<string, unknown> | null }): string | null {
  const beneficiary = creator.payment_details?.beneficiary_name;
  return creator.legal_name?.trim() || (typeof beneficiary === 'string' ? beneficiary.trim() : '') || null;
}
