import type { Row } from './types';
export { postingDocumentDate, postingDocumentNumber } from '../queue-display';

/** Integer cents keep the new display subtotals exact, including large amounts.
 * These are presentation calculations only; the server owns financial writes. */
export function cents(value: string | number): bigint {
  const raw = String(value).trim();
  const match = /^(-?)(\d+)(?:\.(\d*))?$/.exec(raw);
  if (!match) return BigInt(0);
  const fraction = (match[3] ?? '').padEnd(3, '0');
  const amount = BigInt(match[2]) * BigInt(100) + BigInt(fraction.slice(0, 2))
    + (Number(fraction[2]) >= 5 ? BigInt(1) : BigInt(0));
  return match[1] ? -amount : amount;
}
export function decimal(value: bigint): string {
  const magnitude = value < BigInt(0) ? -value : value;
  return (value < BigInt(0) ? '-' : '') + String(magnitude / BigInt(100))
    + '.' + String(magnitude % BigInt(100)).padStart(2, '0');
}
export function money(value: string | number): string {
  const [whole, fraction] = decimal(cents(value)).split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction;
}
export interface CurrencyTotal {
  currency: string; count: number; net: string; tax: string; total: string;
}
export function totalsByCurrency(rows: Row[]): CurrencyTotal[] {
  const groups = new Map<string, { count: number; net: bigint; tax: bigint; total: bigint }>();
  for (const row of rows) {
    const sum = groups.get(row.currency) ?? { count: 0, net: BigInt(0), tax: BigInt(0), total: BigInt(0) };
    sum.count++;
    sum.net += cents(row.net); sum.tax += cents(row.tax); sum.total += cents(row.total);
    groups.set(row.currency, sum);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([currency, sum]) => ({
    currency, count: sum.count, net: decimal(sum.net), tax: decimal(sum.tax), total: decimal(sum.total),
  }));
}

export type AmountProblem = null | 'not_a_number' | 'negative' | 'too_many_decimals' | 'too_large';
export function checkAmount(raw: string): AmountProblem {
  const value = raw.trim();
  if (!value) return null;
  if (value.startsWith('-')) return 'negative';
  if (/^\d+\.\d{3,}$/.test(value)) return 'too_many_decimals';
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return 'not_a_number';
  if (value.split('.')[0].length > 16) return 'too_large';
  return null;
}
export const AMOUNT_MESSAGE: Record<Exclude<AmountProblem, null>, string> = {
  not_a_number: 'Enter a number.',
  negative: 'Negative amounts are not accepted.',
  too_many_decimals: 'Use at most two decimals.',
  too_large: 'Amount is too large.',
};
export const sumAmounts = (amounts: Record<string, string>): string =>
  decimal(Object.values(amounts).reduce((sum, value) =>
    checkAmount(value) ? sum : sum + cents(value), BigInt(0)));
export const allocationLines = (amounts: Record<string, string>) =>
  Object.entries(amounts).filter(([, value]) => value.trim() && cents(value) !== BigInt(0))
    .map(([id, amount]) => ({ id, amount: amount.trim() }));
