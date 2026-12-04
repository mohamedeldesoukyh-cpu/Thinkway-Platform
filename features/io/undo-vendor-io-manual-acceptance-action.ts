"use server";

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function undoVendorIoManualAcceptanceAction(input: { ioId: string; campaignId: string; approvedAt: string; reason: string }) {
  const parsed = z.object({ ioId: z.string().uuid(), campaignId: z.string().uuid(), approvedAt: z.string().datetime({ offset: true }), reason: z.string().trim().min(3).max(500) }).safeParse(input);
  if (!parsed.success) return { ok: false, message: 'Refresh the IO and enter a reason for undoing the manual acceptance.' };
  const db = await createSupabaseServerClient();
  const v = parsed.data;
  const { error } = await db.rpc('undo_vendor_io_manual_acceptance' as never, { p_io: v.ioId, p_campaign: v.campaignId, p_approved_at: v.approvedAt, p_reason: v.reason } as never);
  if (error) return { ok: false, message: error.message };
  revalidatePath('/campaigns', 'layout');
  revalidatePath('/ios/vendor');
  return { ok: true, message: 'Manual acceptance undone. You can now send the IO for approval.' };
}
