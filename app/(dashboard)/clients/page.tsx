import { requirePermission } from "@/lib/auth/permissions-server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PageAlert } from "@/components/ui/page-alert";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ClientsListSection } from "@/features/clients/components/clients-list-section";
import { NewClientDialog } from "@/features/clients/components/new-client-dialog";
import { getClientsList } from "@/features/clients/queries";
import { buildCurrencyOptions } from "@/lib/master-data/currency-options";
import { getGroupsForSelect, getMasterDataOptions } from "@/lib/master-data/queries";

type ClientsPageProps = {
  searchParams: Promise<{
    page?: string;
    q?: string;
    new?: string;
  }>;
};

export default async function ClientsPage({ searchParams }: ClientsPageProps) {
  const params = await searchParams;
  const openNew = params.new === "1" && "userId" in await requirePermission(await createSupabaseServerClient(), "clients.write");
  const page = Number(params.page) || 1;
  const search = params.q?.trim() ?? "";

  let list;
  let groups: Awaited<ReturnType<typeof getGroupsForSelect>> = [];
  let currencyOptions: { value: string; label: string }[] = [];
  let errorMessage: string | null = null;

  try {
    const [listResult, groupsResult, masterData] = await Promise.all([
      getClientsList({ page, search }),
      getGroupsForSelect(),
      getMasterDataOptions(),
    ]);
    list = listResult;
    groups = groupsResult;
    currencyOptions = buildCurrencyOptions(masterData.currencies);
  } catch (error) {
    errorMessage =
      error instanceof Error ? error.message : "Failed to load clients.";
    list = {
      clients: [],
      total: 0,
      page: 1,
      pageSize: 10,
      totalPages: 1,
    };
  }

  const { clients, total, totalPages } = list;
  const hasSearch = Boolean(search);
  const meta =
    total === 1
      ? "1 legal entity"
      : `${total} legal entities` + (hasSearch ? ` matching "${search}"` : "");

  return (
    <DashboardShell
      title="Clients"
      hideDesktopHeader
      hidePageHeader
      platformV6
      workspaceNavActive="clients"
      containedMain
      mainClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <ClientsListSection
        clients={clients}
        meta={meta}
        hasSearch={hasSearch}
        page={list.page}
        totalPages={totalPages}
        search={search}
        newClientAction={
          <NewClientDialog key={String(openNew)} initialOpen={openNew}
            groups={groups}
            currencyOptions={currencyOptions}
            triggerClassName="tw-b sm pri"
            triggerLabel="+ New client"
          />
        }
        errorSlot={
          errorMessage ? (
            <div className="border-b px-4 py-3">
              <PageAlert>{errorMessage}</PageAlert>
            </div>
          ) : null
        }
      />
    </DashboardShell>
  );
}
