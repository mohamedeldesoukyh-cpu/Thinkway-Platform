export const INVOICE_CHANGED='thinkway:creator-invoice-changed';
/** Notify open posting screens without transferring invoice or financial data. */
export function notifyInvoiceChanged(){
 window.dispatchEvent(new Event(INVOICE_CHANGED));
 try{localStorage.setItem(INVOICE_CHANGED,crypto.randomUUID());}catch{/* Storage can be disabled. */}
}
