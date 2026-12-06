import {formatDocumentNumberForDisplay} from "@/lib/documents/format-document-number";
export function postingDocumentNumber(value: string, _type: string) {
  return formatDocumentNumberForDisplay(value);
}

export function postingDocumentDate(value: string) {
  const date = new Date(value + 'T12:00:00Z');
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en-GB', { day:'2-digit', month:'short', year:'numeric', timeZone:'UTC' }).format(date);
}
