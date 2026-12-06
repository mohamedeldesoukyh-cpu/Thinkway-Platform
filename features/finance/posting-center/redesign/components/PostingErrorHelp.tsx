import React from 'react';

export function PostingErrorHelp({ error, posted, company, journal }: {
  error: string; posted: boolean; company: string; journal: string | null;
}) {
  const released = posted && /Revenue prebilling has already been released/i.test(error);
  const hint = released
    ? 'This client invoice has linked revenue-recognition entries. For creator VAT, receive the supplier invoice against the existing cost instead; do not unpost the client invoice.'
    : 'Open the steps below and review the linked document before retrying. Retrying alone does not resolve the reported restriction.';
  return <details style={{ flexBasis: '100%', maxWidth: 520, fontSize: 12, lineHeight: 1.5 }}>
    <summary title={hint} style={{ cursor: 'pointer', color: '#1754b8', fontWeight: 600 }}>Why blocked / next steps</summary>
    <div style={{ padding: '8px 0' }}>
      <p>{hint}</p>
      {released ? <ol style={{ paddingLeft: 20, margin: '8px 0' }}>
        <li>For creator VAT: open Cost invoices, find the existing creator cost for this campaign, then choose Review.</li>
        <li>Choose Receive supplier invoice for an internal cost, or Revise supplier invoice for an existing supplier invoice. Enter the supplier number, date, net and VAT amounts. Existing payment allocations are retained.</li>
        <li>If the client invoice itself is wrong, review its JV and linked revenue-recognition entries with Accounting. Use Unpost with a correction reason to return the client invoice and its linked recognition JVs to pending. Edit the invoice, then repost it: the same JV numbers are retained and amounts are recalculated. Closed periods or other restrictions must be resolved first. Do not delete journals or record replacement payments.</li>
      </ol> : <ol style={{ paddingLeft: 20, margin: '8px 0' }}>
        <li>Read the row error and open the linked JV to identify the affected document.</li>
        <li>Resolve the specific restriction in Accounting. If its correction action is unavailable, have an Accounting manager review it.</li>
        <li>Return here, choose Browse to refresh, reselect the document and retry only after the restriction has been resolved.</li>
      </ol>}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        {released && <a target="_blank" rel="noopener noreferrer" className="pa-jv" href={`/accounting?company=${encodeURIComponent(company)}#costs`}>Open cost invoices</a>}
        {journal && <a target="_blank" rel="noopener noreferrer" className="pa-jv" href={`/accounting?company=${encodeURIComponent(company)}&journal=${encodeURIComponent(journal)}#journals`}>Review linked JV</a>}
      </div>
    </div>
  </details>;
}
