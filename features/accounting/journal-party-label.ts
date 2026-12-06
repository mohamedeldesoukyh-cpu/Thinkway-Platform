import { partyCode } from './party-code';
import { formatCreatorDisplayName } from '@/lib/text/decode-html-entities';

type PartyLine = { client_id: string | null; vendor_id: string | null; client_code: string | null; vendor_code: string | null };
type DirectoryParty = { id: string; code: string; name: string; is_agency?: boolean };

/** Resolve each distinct identity once, including parties on historical journals. */
export async function journalPartyLabels(
  lines: PartyLine[],
  lookup: (kind: 'client' | 'vendor', id: string) => Promise<DirectoryParty[]>,
): Promise<string[]> {
  const identities = new Map<string, Promise<DirectoryParty | undefined>>();
  for (const line of lines) {
    const kind = line.client_id ? 'client' : 'vendor';
    const id = line.client_id || line.vendor_id;
    if (id && !identities.has(`${kind}:${id}`)) {
      identities.set(`${kind}:${id}`, lookup(kind, id).then(rows => rows.find(row => row.id === id)));
    }
  }
  return Promise.all(lines.map(async line => {
    const kind = line.client_id ? 'client' : 'vendor';
    const id = line.client_id || line.vendor_id;
    const party = id ? await identities.get(`${kind}:${id}`) : undefined;
    const code = partyCode(party?.code || line.client_code || line.vendor_code);
    const name = kind === 'vendor' && !party?.is_agency ? formatCreatorDisplayName(party?.name) : party?.name?.trim();
    return [code, name && partyCode(name) !== code ? name : ''].filter(Boolean).join(' · ');
  }));
}
