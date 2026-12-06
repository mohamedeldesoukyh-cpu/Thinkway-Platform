/** Mark app document tabs without retaining an opener or touching source-page state. */
export function documentTabDestination(href: string, origin: string): string {
  const url = new URL(href, origin);
  if (url.origin !== origin) return href;
  const invoice = url.pathname.startsWith('/billing/invoices/');
  const voucher = url.pathname === '/accounting' && ['#journals', '#receipts', '#payments'].includes(url.hash);
  if (!invoice && !voucher) return href;
  url.searchParams.set('documentTab', '1');
  return url.toString();
}

export function closeDocumentTab(fallback: () => void): void {
  if (new URL(window.location.href).searchParams.get('documentTab') !== '1') {
    fallback();
    return;
  }
  window.close();
  // Browsers can refuse to close a URL pasted into a manually opened tab.
  window.setTimeout(() => { if (!window.closed) fallback(); }, 200);
}
