// Inherits its client boundary from the enclosing Media workspace.
import {ReceiptInvoicePicker} from './receipt-invoice-picker';
import {mediaSettlementUrl} from '@/features/accounting/media-handoff';
import {formatDocumentNumberForDisplay} from '@/lib/documents/format-document-number';
import type {CollectionInvoiceRow} from '@/lib/collections/queries/load-collection-invoices';
import type {AnalyticsCurrencyContext} from '@/lib/analytics/types/metrics';
export function PaymentAllocationSection({invoices}:{invoices:CollectionInvoiceRow[];currency:AnalyticsCurrencyContext}) {
 return <ReceiptInvoicePicker invoices={invoices}/>;
}
