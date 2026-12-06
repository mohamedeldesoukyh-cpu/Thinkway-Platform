import {formatDocumentNumberForDisplay} from "@/lib/documents/format-document-number";
// Rendered only inside the existing client-side IO row actions and detail sheet.
import { useId, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useRefreshCampaignAfterOperationalMutation } from '@/features/campaigns/hooks/campaign-operational-refresh';
import { undoVendorIoManualAcceptanceAction } from '../undo-vendor-io-manual-acceptance-action';
import type { VendorIoRow } from '../types';

export function VendorIoUndoManualAcceptance({ row }: { row: VendorIoRow }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  const refresh = useRefreshCampaignAfterOperationalMutation();
  const reasonId = useId();
  if (!row.manual_acceptance_undo_eligible || !row.approved_at) return null;
  return <>
    <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Undo manual acceptance</Button>
    <Dialog open={open} onOpenChange={value => { if (!pending) setOpen(value); }}>
      <DialogContent><DialogHeader><DialogTitle>Undo manual acceptance</DialogTitle>
        <DialogDescription>{formatDocumentNumberForDisplay(row.document_number)} will return to awaiting acceptance. Its delivery history and original acceptance record will be kept. You can then send the IO for approval. This action does not send an email.</DialogDescription>
      </DialogHeader>
        <Label htmlFor={reasonId}>Reason</Label>
        <Textarea id={reasonId} value={reason} onChange={e => setReason(e.target.value)} maxLength={500} disabled={pending} />
        <DialogFooter><Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>Keep acceptance</Button>
          <Button disabled={pending || reason.trim().length < 3} onClick={() => start(async () => {
            try {
              const result = await undoVendorIoManualAcceptanceAction({ ioId: row.id, campaignId: row.campaign_header_id, approvedAt: row.approved_at!, reason });
              if (!result.ok) { toast.error(result.message); return; }
              toast.success(result.message); setOpen(false); setReason(''); refresh();
            } catch { toast.error('Could not undo acceptance. Your reason has been kept.'); }
          })}>{pending ? 'Undoing…' : 'Undo acceptance'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
