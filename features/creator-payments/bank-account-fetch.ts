import type { loadCreatorBankAccounts } from './actions';

export async function fetchCreatorBankAccounts(creatorId: string, signal: AbortSignal) {
    const response = await fetch(`/api/creator-bank-accounts?creatorId=${encodeURIComponent(creatorId)}`, {
        cache: 'no-store', signal, credentials: 'same-origin',
    });
    if (!response.ok) throw new Error('Could not load saved bank accounts. Please retry.');
    return await response.json() as Awaited<ReturnType<typeof loadCreatorBankAccounts>>;
}
