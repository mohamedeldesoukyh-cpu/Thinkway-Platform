import type { loadCreatorBankAccounts } from './actions';

export async function fetchCreatorBankAccounts(creatorId: string, signal: AbortSignal, mode?: "summary") {
    const params = new URLSearchParams({ creatorId });
    if (mode) params.set("view", mode);
    const response = await fetch(`/api/creator-bank-accounts?${params}`, {
        cache: 'no-store', signal, credentials: 'same-origin',
    });
    return await response.json() as Awaited<ReturnType<typeof loadCreatorBankAccounts>>;
}
