// Inherits AccountingConsole's client boundary.
import { documentParts } from './fiscal-context';

export function VoucherIdentity({number, fallback='Draft · not numbered'}:{number?:string|null;fallback?:string}) {
  const parts=documentParts(number);
  return <span className="tw-ac-voucher-identity"><strong className="tw-ac-jv-identity">{number?(parts.type?`${parts.type} ${parts.number}`:parts.number):fallback}</strong>{parts.year&&<span>Year {parts.year}</span>}</span>;
}
