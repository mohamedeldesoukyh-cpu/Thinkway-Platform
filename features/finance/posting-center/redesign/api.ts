import type { AllocateBody, AllocationData, PostBody, PostingApi, QueuePage, UnpostBody } from './types';
const endpoint = '/api/accounting/media-posting';
async function read<T>(query: Record<string, string>): Promise<T> {
  const response = await fetch(endpoint + '?' + new URLSearchParams(query), { cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not load documents');
  return data as T;
}
async function write(body: PostBody | UnpostBody | AllocateBody): Promise<void> {
  const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Posting request failed');
}
export const mediaPostingApi: PostingApi = {
  browse: q => read<QueuePage>({ ...q, posted: String(q.posted), page: String(q.page) }),
  allocations: q => read<AllocationData>({ ...q, mode: 'allocations' }),
  post: write, unpost: async body => {
    const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Campaign unposting failed');
    return data;
  }, allocate: write,
};
