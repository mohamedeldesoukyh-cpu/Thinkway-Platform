import { loadCreatorBankAccounts } from '@/features/creator-payments/actions';

// Read independently of the client's mutation queue. The loader authenticates
// the request and uses the caller's RLS-scoped client, never a service client.
export async function GET(request: Request) {
    const params = new URL(request.url).searchParams;
    const result = await loadCreatorBankAccounts(params.get('creatorId') ?? '', params.get('view') === 'summary');
    return Response.json(result, {
        status: result.ok ? 200 : 400,
        headers: { 'Cache-Control': 'private, no-store' },
    });
}
