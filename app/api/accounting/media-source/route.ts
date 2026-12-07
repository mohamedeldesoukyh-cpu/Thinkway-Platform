import { NextResponse } from 'next/server';
import { z } from 'zod';
import { accountingContext } from '@/features/accounting/setup-server';

export async function GET(request: Request) {
  try {
    const { db, access } = await accountingContext();
    if (!access.manage) throw new Error('Accounting management access is required to prepare a settlement. Ask Finance to prepare it.');
    const p = new URL(request.url).searchParams;
    if(p.has('creatorPayment') || p.has('mediaReceipt')) {
      let voucher: string | null = null;
      const company=z.string().uuid().parse(p.get('company'));
      if(p.has('creatorPayment')) {
        const id=z.string().regex(/^[0-9a-f-]{36}$/i).parse(p.get('creatorPayment'));
        const found=await db.from('creator_payment_entries').select('accounting_settlement_id').eq('id',id).single();
        if(found.error)throw Error('Creator payment not found or access denied.');
        voucher=found.data.accounting_settlement_id;
        if(!voucher)throw Error('This historical payment has not yet been linked to Accounting. Ask Finance to reconcile it; do not create a second payment.');
      } else {
        const id=z.string().uuid().parse(p.get('mediaReceipt'));
        const found=await db.from('tw_accounting_settlement_payments').select('settlement_id').eq('payment_id',id).maybeSingle();
        if(found.error)throw Error(found.error.message);
        voucher=found.data?.settlement_id??null;
        if(!voucher){
          const earlier=await db.from('tw_accounting_receipts').select('journal_id').eq('payment_id',id).eq('company_id',company).maybeSingle();
          if(earlier.error)throw Error(earlier.error.message);
          if(earlier.data)return NextResponse.json({journal:earlier.data.journal_id,legacyReceipt:id},{headers:{'Cache-Control':'private, no-store'}});
          throw Error('This receipt has not yet been linked to Accounting. Ask Finance to reconcile it; do not record the money again.');
        }
      }
      const found=await db.from('tw_accounting_voucher_register').select('*').eq('id',voucher).eq('company_id',company).single();
      if(found.error)throw Error('Voucher not found in this Accounting company. Choose the company where it was posted.');
      return NextResponse.json({voucher:found.data},{headers:{'Cache-Control':'private, no-store'}});
    }
    if (p.has('invoices')) {
      if (p.get('kind') !== 'receipt' || p.has('invoice') || p.has('assignment')) throw Error('Choose only client invoices for one receipt.');
      const ids = z.array(z.string().uuid()).min(1).max(100).parse(p.getAll('invoices'));
      const { data, error } = await db.rpc('tw_accounting_media_receipt_source', {
        p_company: z.string().uuid().parse(p.get('company')), p_invoices: [...new Set(ids)],
      });
      if (error) throw Error(error.message);
      return NextResponse.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const { data, error } = await db.rpc('tw_accounting_media_source', {
      p_company: z.string().uuid().parse(p.get('company')),
      p_kind: z.enum(['payment', 'receipt']).parse(p.get('kind')),
      p_assignment: z.string().uuid().nullable().parse(p.get('assignment')),
      p_invoice: z.string().uuid().nullable().parse(p.get('invoice')),
      p_client: z.string().uuid().nullable().parse(p.get('client')),
    });
    if (error) throw new Error(error.message);
    return NextResponse.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not prepare settlement.' }, { status: 400 });
  }
}
