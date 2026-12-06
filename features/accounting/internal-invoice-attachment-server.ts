import type { SupabaseClient } from '@supabase/supabase-js';
import { internalInvoiceAttachment } from './internal-invoice-attachment';

/** Caller must authorize journal attachment access before resolving its source. */
export async function loadInternalInvoiceAttachment(db: SupabaseClient, journalId: string) {
  const journal = await db.from('tw_accounting_journals').select('company_id,automatic_source,reference,reversal_of').eq('id', journalId).single();
  if (journal.error) throw new Error(journal.error.message);
  const fields = 'number,document_date,vendor_id,vendor_code,vendor_name,currency,net,tax,description,supporting_reference';
  // Follow the persisted link, including older journals and their reversals.
  let cost = await db.from('tw_accounting_cost_invoices').select(fields)
    .eq('company_id', journal.data.company_id).eq('journal_id', journal.data.reversal_of || journalId).maybeSingle();
  if (cost.error) throw new Error(cost.error.message);
  if (!cost.data && journal.data.automatic_source === 'cost_adjustment') {
    cost = await db.from('tw_accounting_cost_invoices').select(fields)
      .eq('company_id', journal.data.company_id).eq('number', journal.data.reference).maybeSingle();
    if (cost.error) throw new Error(cost.error.message);
  }
  if (!cost.data) return null;
  const company = await db.from('tw_accounting_companies').select('name').eq('id', journal.data.company_id).single();
  if (company.error) throw new Error(company.error.message);
  let source: typeof cost.data & {is_agency?:boolean} = cost.data;
  if (source.vendor_id) {
    const party = await db.rpc('tw_accounting_party_lookup', {p_company:journal.data.company_id,p_kind:'vendor',p_selected:source.vendor_id,p_search:''});
    if (party.error) throw new Error(party.error.message);
    const current = party.data?.find((row:{id:string})=>row.id===source.vendor_id);
    if (current) source = {...source,vendor_name:current.name,is_agency:current.is_agency};
  }
  return internalInvoiceAttachment(source, company.data.name);
}
