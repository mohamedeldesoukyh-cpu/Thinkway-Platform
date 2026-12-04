import { z } from 'zod';

export const mediaDocumentType = z.enum(['client_invoice', 'supplier_invoice', 'internal_cost', 'client_credit_note', 'vendor_credit_note', 'client_debit_note', 'vendor_debit_note']);
const document = { company: z.string().uuid(), type: mediaDocumentType, id: z.string().uuid() };
const version = z.number().int().positive();

// New queue entries have version 0. Posting uses the source token, while
// unposting and allocation require the current persisted document version.
export const mediaPostingRequest = z.discriminatedUnion('operation', [
  z.object({ ...document, operation: z.literal('post'), token: z.string().min(1).max(64), version: z.number().int().nonnegative().optional() }),
  z.object({ ...document, operation: z.literal('unpost'), version, reason: z.string().trim().min(3).max(500) }),
  z.object({ ...document, operation: z.literal('allocate'), version, lines: z.array(z.object({ id: z.string().uuid(), amount: z.string().regex(/^\d{1,16}(\.\d{1,2})?$/) })).max(200) }),
]);

export function parseMediaPostingRequest(value: unknown) {
  const result = mediaPostingRequest.safeParse(value);
  if (!result.success) throw new Error('Invalid posting request. Browse again to refresh the document, and provide the required confirmation.');
  return result.data;
}
