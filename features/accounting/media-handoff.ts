export type MediaSettlementSource = { kind: 'payment' | 'receipt'; assignment?: string; invoice?: string; invoices?: string[]; client?: string };

export function mediaSettlementUrl(source: MediaSettlementSource) {
  const query = new URLSearchParams({ prepare: source.kind });
  if (source.assignment) query.set('assignment', source.assignment);
  if (source.invoice) query.set('invoice', source.invoice);
  for (const id of new Set(source.invoices ?? [])) query.append('invoices', id);
  if (source.client) query.set('client', source.client);
  return `/accounting?${query}#${source.kind === 'payment' ? 'payments' : 'receipts'}`;
}

export function notifyMediaSettlementSaved() {
  try { localStorage.setItem('thinkway-accounting-settlement', String(Date.now())); } catch { /* Focus refresh remains available. */ }
}
