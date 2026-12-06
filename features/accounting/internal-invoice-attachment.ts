import { formatDocumentReferences, formatDocumentNumberForDisplay } from '@/lib/documents/format-document-number';
import { cents, decimal } from './journal-model';
import { partyCode } from './party-code';
import type { FormattedReport } from './formatted-report-model';

export type InternalInvoiceSource = {
  number: string | null; document_date: string; vendor_code: string; vendor_name: string;
  currency: string; net: string | number; tax: string | number; description: string;
  supporting_reference: string | null;
};

export function internalInvoiceAttachment(source: InternalInvoiceSource, company: string): FormattedReport {
  const number = formatDocumentNumberForDisplay(source.number);
  return {
    signatures: true, title: 'Internal invoice', company, downloadName: `Internal-invoice-${number}`,
    caption: 'Internal cost supporting document · ' + source.document_date,
    sections: [{
      orientation: 'portrait', heading: 'Internal invoice · ' + number,
      columns: ['Details', 'Value'], rows: [
        ['Creator / vendor', [partyCode(source.vendor_code), source.vendor_name].filter(Boolean).join(' · ')],
        ['Description', formatDocumentReferences(source.description)],
        ['Supporting reference', formatDocumentReferences(source.supporting_reference ?? '')],
        ['Currency', source.currency],
        ['Net', decimal(cents(String(source.net)))],
        ['Tax', decimal(cents(String(source.tax)))],
        ['Total', decimal(cents(String(source.net)) + cents(String(source.tax)))],
      ],
    }],
  };
}
