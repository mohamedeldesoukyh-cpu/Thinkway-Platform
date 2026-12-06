import { accountingDocumentText } from './party-code';
import { cents, decimal, type JournalLine } from './journal-model';

/** Presentation of automatic transactions: retain accounting dimensions and sum exact cents. */
export function consolidateAssignmentLines(lines: JournalLine[], enabled = true): JournalLine[] {
  if (!enabled) return lines;
  const groups = new Map<string, { line: JournalLine; descriptions: string[] }>();
  const result: { line: JournalLine; descriptions: string[] }[] = [];
  for (const line of lines) {
    const assignment = line.description.match(/\b(?:TW-\d{4}-\d+-[A-Z]+|Camp#\d{2,4}-\d+-[A-Z]+)\b/)?.[0];
    const key = assignment ? JSON.stringify([assignment, line.account, line.clientId, line.vendorId, line.auxiliaryId, line.lineCurrency, line.lineRate, cents(line.debit) > BigInt(0) ? 'D' : 'C']) : null;
    const prior = key ? groups.get(key) : undefined;
    if (!prior) {
      const entry = { line: { ...line }, descriptions: [line.description] };
      result.push(entry); if (key) groups.set(key, entry);
    } else {
      for (const field of ['debit', 'credit', 'foreignDebit', 'foreignCredit'] as const) {
        prior.line[field] = decimal(cents(prior.line[field] || '0') + cents(line[field] || '0'));
      }
      prior.line.enteredAmount = null; prior.line.enteredSide = null;
      prior.descriptions.push(line.description);
    }
  }
  return result.map(({ line, descriptions }) => {
    if (descriptions.length < 2) return line;
    const clean = descriptions.map(accountingDocumentText);
    const platforms = [...new Set(clean.flatMap(text => text.match(/\b(?:IG|TT|FB|YT)\b/g) || []))];
    const name = clean[0].split(/\s*[·•]\s*/)[0];
    const installment = clean[0].match(/\d+(?:\.\d+)?% of original billable amount/i)?.[0];
    return { ...line, description: [name, platforms.join(', '), installment].filter(Boolean).join(' / ') };
  });
}
