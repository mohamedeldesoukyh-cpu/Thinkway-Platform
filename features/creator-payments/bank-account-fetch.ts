import type { loadCreatorBankAccounts } from './actions';

export async function fetchCreatorBankAccounts(creatorId: string, signal: AbortSignal) {
    const response = await fetch(`/api/creator-bank-accounts?creatorId=${encodeURIComponent(creatorId)}`, {
        cache: 'no-store', signal, credentials: 'same-origin',
    });
    return await response.json() as Awaited<ReturnType<typeof loadCreatorBankAccounts>>;
}
