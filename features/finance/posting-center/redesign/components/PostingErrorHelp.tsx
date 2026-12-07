import React from 'react';

export function postingErrorGuidance(error: string, posted: boolean) {
  const account = error.match(/Select an active (.+?) (Control|Posting) account \(([^)]+)\)/i);
  if (account) {
    const [, type, kind, code] = account;
    const inputVat = code === '141001' && type === 'Asset' && kind === 'Control';
    return {
      title: inputVat ? 'Input VAT account needs setup' : `Account ${code} needs setup`,
      steps: inputVat ? [
        'Open posting settings. Set Input VAT to an active Asset / Control account with Supplier / creator subledger and Debit balance.',
        'If none exists, create a new control account in Chart of accounts. Keep accounts with existing entries unchanged.',
        'Save the mapping, return here and post the selected invoice again.',
      ] : [
        `Open posting settings and check account ${code}. It must be active, type ${type}, use ${kind}, with the required normal balance and subledger.`,
        'Select a compatible account, save the mapping, then retry the selected document.',
      ],
      links: [{ label: 'Open posting settings', hash: 'mapping' }, { label: 'Chart of accounts', hash: 'chart' }],
    };
  }
  if (/period.*(locked|closed)|(locked|closed).*period/i.test(error)) {
    return { title: 'Accounting period is locked', steps: [
      'Ask the Accounting manager to review and reopen the document’s period if correction is permitted.',
      'Once reopened, return here and retry the selected document.',
    ], links: [] };
  }
  if (posted && /Revenue prebilling has already been released/i.test(error)) {
    return { title: 'Invoice has linked revenue recognition', steps: [
      'For creator VAT, open the existing cost: choose Receive supplier invoice or Revise supplier invoice. Existing payment allocations are retained.',
      'For a client invoice correction, unpost with a reason, edit, then repost. Linked recognition JVs return to pending; the same JV numbers are retained.',
    ], links: [{ label: 'Open cost invoices', hash: 'costs' }] };
  }
  return { title: 'Posting action failed', steps: [
    'Share the system message below and this document number with your Accounting administrator. No specific correction is available for this error.',
  ], links: [] };
}

export function PostingErrorHelp({ error, posted, company, journal }: {
  error: string; posted: boolean; company: string; journal: string | null;
}) {
  const guidance = postingErrorGuidance(error, posted);
  return <details className="pa-error-help">
    <summary title={guidance.steps[0]}>How to fix</summary>
    <ol>{guidance.steps.map(step => <li key={step}>{step}</li>)}</ol>
    <div className="pa-error-help__links">
      {guidance.links.map(link => <a key={link.hash} target="_blank" rel="noopener noreferrer" className="pa-jv" href={`/accounting?company=${encodeURIComponent(company)}#${link.hash}`}>{link.label}</a>)}
      {journal && <a target="_blank" rel="noopener noreferrer" className="pa-jv" href={`/accounting?company=${encodeURIComponent(company)}&journal=${encodeURIComponent(journal)}#journals`}>Review linked JV</a>}
    </div>
    <p className="pa-dim">System message: {error}</p>
  </details>;
}
