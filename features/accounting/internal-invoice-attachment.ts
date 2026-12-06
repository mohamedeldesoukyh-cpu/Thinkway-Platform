import { formatDocumentReferences, formatDocumentNumberForDisplay } from '@/lib/documents/format-document-number';
import { cents, decimal } from './journal-model';
import { partyCode, accountingDisplayText } from './party-code';
import { formatCreatorDisplayName } from '@/lib/text/decode-html-entities';
import type { FormattedReport } from './formatted-report-model';

export type InternalInvoiceSource = {
  number: string | null; document_date: string; vendor_code: string; vendor_name: string;
  currency: string; net: string | number; tax: string | number; description: string;
  supporting_reference: string | null;
  is_agency?: boolean;
};

export function internalInvoiceAttachment(source: InternalInvoiceSource, company: string): FormattedReport {
  const number = formatDocumentNumberForDisplay(source.number);
  return {
    signatures: true, title: 'Internal invoice', company, downloadName: `Internal-invoice-${number}`,
    caption: 'Internal cost supporting document · ' + source.document_date,
    sections: [{
      orientation: 'portrait', heading: 'Internal invoice · ' + number,
      columns: ['Details', 'Value'], rows: [
        [source.is_agency ? 'Agency / vendor' : 'Creator / vendor', [partyCode(source.vendor_code), source.is_agency ? source.vendor_name : formatCreatorDisplayName(source.vendor_name)].filter(Boolean).join(' · ')],
        ['Description', accountingDisplayText(formatDocumentReferences(source.description))],
        ['Supporting reference', formatDocumentReferences(source.supporting_reference ?? '')],
        ['Currency', source.currency],
        ['Net', decimal(cents(String(source.net)))],
        ['Tax', decimal(cents(String(source.tax)))],
        ['Total', decimal(cents(String(source.net)) + cents(String(source.tax)))],
      ],
    }],
  };
}
