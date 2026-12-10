import { DiscoverySuiteMasthead } from "@/features/discovery/components/design-system/discovery-suite-masthead";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { PlatformErrorBoundary } from "@/components/platform/error-boundary";
import { ClientIosWorkspace } from "@/features/io/components/client-ios-workspace";
import { IoSearchFilters } from "@/features/io/components/io-search-filters";
import { getClientIos, getClientIoSendRecipients } from "@/features/io/queries";

type Props = {
  searchParams: Promise<{ q?: string; status?: string; io?: string; client?: string }>;
};

export default async function ClientIosPage({ searchParams }: Props) {
  const params = await searchParams;
  const rows = await getClientIos({ status: params.status, clientId: params.client });
  const selected = params.io ? rows.find((row) => row.id === params.io) ?? null : rows[0] ?? null;
  const clientIds = [...new Set(rows.map((row) => row.client_id))];
  const recipientEntries = await Promise.all(
    clientIds.map(async (clientId) => [clientId, await getClientIoSendRecipients(clientId)] as const)
  );
  const recipientsByClientId = Object.fromEntries(recipientEntries);

  const campaignId = selected?.campaign_header_id ?? null;
  const backFallbackHref = campaignId
    ? `/campaigns/${campaignId}`
    : "/ios/client";

  return (
    <DashboardShell
      title="Client IOs"
      hideDesktopHeader
      hidePageHeader
      platformV6
      containedMain
      backFallbackHref={backFallbackHref}
      backLabel={campaignId ? "Back to campaign" : "Back to client IOs"}
    >
      <DiscoverySuiteMasthead
        title="Client IOs"
        appearance="campaign"
        subtitle="Campaign-level IO tracking for clients. Draft, send and approve."
        hideJump
        freezeOnScroll={false}
      />
      <div className="min-h-0 min-w-0 flex-1 overflow-auto px-4 py-4 md:px-[22px]">
      <PlatformErrorBoundary surface="ios">
        <ClientIosWorkspace
          rows={rows}
          initialSelectedId={selected?.id ?? null}
          recipientsByClientId={recipientsByClientId}
          leading={
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold tracking-tight text-foreground">
                Client IO register
              </h2>
              <IoSearchFilters
                statuses={[
                  { value: "all", label: "All statuses" },
                  { value: "draft", label: "Draft" },
                  { value: "generated", label: "Generated" },
                  { value: "sent", label: "Sent" },
                  { value: "approved", label: "Approved" },
                ]}
              />
            </div>
          }
        />
      </PlatformErrorBoundary>
      </div>
    </DashboardShell>
  );
}

