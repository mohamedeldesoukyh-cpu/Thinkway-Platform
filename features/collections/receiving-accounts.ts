export type ReceivingAccount = { id: string; company_id: string; company_name: string; account_code: string; number: number; name: string; bank_currency: string | null; parent_auxiliary_id: string | null };
export type ReceiptAccount = { auxiliary_id: string; company_id: string; company_name: string; account_code: string; auxiliary_number: number; name: string; currency: string | null };
export function accountMatchesCurrency(account: ReceivingAccount, currency?: string) {
  return !currency || !account.bank_currency || account.bank_currency === currency;
}
