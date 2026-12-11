import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { searchCreators } from "@/lib/creators/fts-search";
import { documentNumberLookupCandidates, formatDocumentNumberForDisplay } from "@/lib/documents/format-document-number";
import type { ModuleAccess } from "@/lib/auth/module-access";
import { SEARCH_UUID, type SearchItem } from "./navigation";

type Row = Record<string, string | null | undefined> & { id: string };
type Provider = {
  table: string;
  category: string;
  icon: SearchItem["icon"];
  label: string;
  match: string[];
  extra?: string[];
  permission?: string;
  accounting?: boolean;
  href: (row: Row) => string;
};
const providers: Provider[] = [
  { table: "clients", category: "Clients", icon: "client", label: "name", match: ["name", "name_ar", "legal_name", "document_number"], href: row => "/clients/" + row.id },
  { table: "brands", category: "Clients", icon: "brand", label: "name", match: ["name"], href: row => "/brands?q=" + encodeURIComponent(row.name ?? "") },
  { table: "influencers", category: "Vendors", icon: "vendor", label: "display_name", match: ["display_name", "legal_name", "document_number"], href: row => "/vendors/" + row.id },
  { table: "campaign_headers", category: "Campaigns", icon: "camp", label: "name", match: ["name", "document_number"], href: row => "/campaigns/" + row.id },
  { table: "discovery_shortlists", category: "Campaigns", icon: "list", label: "name", match: ["name", "serial_number"], permission: "discovery.read", href: row => "/discovery/shortlists/" + row.id },
  { table: "quotations", category: "Documents", icon: "quote", label: "serial_number", match: ["name", "serial_number"], permission: "discovery.read", href: row => "/discovery/quotations/" + row.id },
  { table: "client_ios", category: "Documents", icon: "doc", label: "document_number", match: ["document_number"], permission: "client_ios.read", href: row => "/ios/client/" + row.id + "/preview" },
  { table: "vendor_ios", category: "Documents", icon: "doc", label: "document_number", match: ["document_number"], permission: "finance.read", href: row => "/ios/vendor/" + row.id + "/preview" },
  { table: "invoices", category: "Finance", icon: "bill", label: "document_number", match: ["document_number"], permission: "finance.read", href: row => "/billing/invoices/" + row.id },
  { table: "campaign_headers", category: "Finance", icon: "po", label: "po_number", match: ["po_number"], permission: "finance.read", href: row => "/finance/po-tracker?campaign_id=" + row.id },
  { table: "payments", category: "Finance", icon: "coll", label: "document_number", match: ["document_number", "reference_number"], extra: ["client_id", "currency"], permission: "finance.read", href: row => "/collections?" + new URLSearchParams({ tab: "record", client: row.client_id ?? "", currency: row.currency ?? "", receipt: row.id }) },
  { table: "tw_accounting_journals", category: "Accounting", icon: "post", label: "voucher_number", match: ["voucher_number", "reference"], extra: ["company_id", "workflow", "entry_kind"], accounting: true, href: row => "/accounting?company=" + encodeURIComponent(row.company_id ?? "") + "&journal=" + row.id + (row.workflow === "opening" ? "#opening" : row.workflow === "transfer" ? "#transfers" : row.entry_kind === "expense" ? "#expenses" : "#journals") },
  { table: "profiles", category: "Administration", icon: "users", label: "full_name", match: ["full_name", "email"], permission: "settings.read", href: row => "/settings/users?q=" + encodeURIComponent(row.email ?? row.full_name ?? "") },
  { table: "roles", category: "Administration", icon: "role", label: "name", match: ["name", "slug"], permission: "settings.read", href: row => "/settings/access-control?role=" + encodeURIComponent(row.slug ?? "") },
];

export const recordPermissions = [...new Set(providers.flatMap(item => item.permission ?? []))];

const PER_PROVIDER = 4;

function quoteLike(pattern: string) {
  return '"' + pattern.replaceAll('"', '\\"').replaceAll("_", "\\\\_") + '"';
}

async function searchProvider(db: SupabaseClient, provider: Provider, term: string, signal: AbortSignal) {
  const fields = [...new Set(["id", provider.label, ...provider.match, ...(provider.extra ?? [])])];
  let query = db.from(provider.table).select(fields.join(",")).not(provider.label, "is", null);
  if (provider.table === "discovery_shortlists") query = query.eq("is_archived", false);
  if (provider.table === "payments") query = query.eq("status", "completed");
  if (SEARCH_UUID.test(term) && !(provider.table === "campaign_headers" && provider.label === "po_number")) {
    query = query.eq("id", term);
  } else {
    // PostgREST quoted value keeps commas, periods and parentheses in user input literal.
    const pattern = quoteLike("%" + term + "%");
    const filters = provider.match.map(column => column + ".ilike." + pattern);
    const candidates = documentNumberLookupCandidates(term).slice(1);
    for (const field of provider.match.filter(column => /number|reference/.test(column))) {
      for (const value of candidates) filters.push(field + ".ilike." + quoteLike(value));
    }
    query = query.or(filters.join(","));
  }
  const { data, error } = await query.order(provider.label).limit(PER_PROVIDER).abortSignal(signal);
  if (error) throw new Error("A record source is unavailable.");
  return ((data ?? []) as unknown as Row[]).flatMap((row): SearchItem[] => {
    if (!SEARCH_UUID.test(row.id)) return [];
    const value = row[provider.label]?.trim() || row[provider.match[1]]?.trim();
    if (!value) return [];
    const label = /number$/.test(provider.label) && provider.label !== "po_number" ? formatDocumentNumberForDisplay(value) : value;
    const reference = provider.match.filter(field => field !== "email" && /number|reference|slug/.test(field))
      .map(field => row[field]).find(reference => reference && reference !== value);
    const source = provider.table === "campaign_headers" && provider.label === "po_number" ? "Purchase order" :
      provider.table === "payments" ? "Receipt" :
      provider.table === "quotations" ? "Quotation" :
      provider.table === "client_ios" ? "Client IO" :
      provider.table === "vendor_ios" ? "Vendor IO" :
      provider.table === "invoices" ? "Invoice" :
      provider.table === "tw_accounting_journals" ? "Journal" : provider.category;
    return [{ href: provider.href(row), label, description: reference ? source + " · " + reference : source, category: provider.category, icon: provider.icon }];
  });
}

async function creatorMatches(db: SupabaseClient, term: string, signal: AbortSignal) {
  // The existing ranking RPC bypasses RLS. Every hit must survive a second read through the caller's RLS.
  const exact = SEARCH_UUID.test(term);
  const ranked = exact ? [] : (await searchCreators(db, term, 12)).hits;
  const influencerIds = exact ? [term] : ranked.filter(hit => hit.source_type === "influencer").map(hit => hit.creator_id);
  const discoveredIds = exact ? [term] : ranked.filter(hit => hit.source_type === "discovered").map(hit => hit.creator_id);
  const [influencers, discovered] = await Promise.all([
    influencerIds.length ? db.from("influencers").select("id, display_name").in("id", influencerIds).abortSignal(signal) : null,
    discoveredIds.length ? db.from("discovered_profiles").select("id, display_name, username").in("id", discoveredIds).abortSignal(signal) : null,
  ]);
  if (influencers?.error || discovered?.error) throw new Error("Creator search is unavailable.");
  const items = new Map<string, SearchItem>();
  function add(id: string, label: string, handle?: string) {
    items.set(id, {
      href: "/discovery/search?creator=" + encodeURIComponent(id),
      label, description: handle ? "Global Creator Profile · @" + handle : "Global Creator Profile",
      category: "Creators", icon: "search",
    });
  }
  for (const row of influencers?.data ?? []) add("inf:" + row.id, row.display_name);
  for (const row of discovered?.data ?? []) add("dis:" + row.id, row.display_name || row.username, row.username);
  const ordered = exact ? [...items.keys()] : ranked.map(hit =>
    (hit.source_type === "discovered" ? "dis:" : "inf:") + hit.creator_id);
  return ordered.flatMap(id => items.get(id) ?? []).slice(0, PER_PROVIDER);
}

export async function searchRecords(db: SupabaseClient, permissions: ReadonlySet<string>, modules: ModuleAccess, term: string, signal: AbortSignal) {
  const reads = providers
    .filter(provider => (provider.accounting ? modules.accounting : modules.media) && (!provider.permission || permissions.has(provider.permission)))
    .map(provider => searchProvider(db, provider, term, signal));
  if (permissions.has("discovery.read")) reads.unshift(creatorMatches(db, term, signal));
  const settled = await Promise.allSettled(reads);
  const items = settled.flatMap(result => result.status === "fulfilled" ? result.value : []);
  return { items, partial: settled.some(result => result.status === "rejected") };
}
