import type { Metadata } from "next";
import { Suspense } from "react";

import { ThinkwayRouteLoading } from "@/components/layout/thinkway-page-loader";
import { CreatorSearchWorkspace } from "@/features/discovery/components/creator-search/creator-search-workspace";
import { DiscoveryPageShell } from "@/features/discovery/components/discovery-page-shell";
import { loadCampaignIntelligenceWorkspaceAction } from "@/features/campaign-intelligence-profile/actions/profile-actions";
import { metadataTitleForEntity } from "@/lib/routing/entity-page";
import { createSupabaseServerClient, getRequestAuth } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/permissions-server";
import { SEARCH_UUID } from "@/lib/search/navigation";
import { getUnifiedCreatorsBatchAction } from "@/features/campaigns/creator-discovery-actions";

type PageProps = {
  searchParams: Promise<{ profileId?: string; creator?: string }>;
};

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const { profileId } = await searchParams;
  const trimmedProfileId = profileId?.trim();
  if (!trimmedProfileId) {
    return { title: "Creator search" };
  }

  const briefState = await loadCampaignIntelligenceWorkspaceAction(trimmedProfileId);
  const profileName = briefState?.profile?.campaignName?.trim();
  if (!profileName) {
    return { title: "Creator search" };
  }

  return {
    title: metadataTitleForEntity({ id: trimmedProfileId, name: profileName }),
  };
}

async function loadLinkedCreator(reference: unknown) {
  if (typeof reference !== "string") return null;
  const [source, id, ...rest] = reference.split(":");
  if (rest.length || !SEARCH_UUID.test(id ?? "") || (source !== "inf" && source !== "dis")) return null;
  const db = await createSupabaseServerClient();
  if ("error" in await requirePermission(db, "discovery.read")) return null;
  const { data } = await db.from(source === "inf" ? "influencers" : "discovered_profiles")
    .select("id").eq("id", id).maybeSingle();
  if (!data) return null;
  const [creator] = await getUnifiedCreatorsBatchAction([reference], { includeSavedAnalytics: true });
  return creator ?? null;
}

export default async function CreatorSearchPage({ searchParams }: PageProps) {
  const { profileId, creator: creatorRef } = await searchParams;
  // Same request-scoped auth as InternalWorkspaceGate — no extra client round-trip for cache keys.
  const { user } = await getRequestAuth();
  const initialBriefState = profileId?.trim()
    ? await loadCampaignIntelligenceWorkspaceAction(profileId.trim())
    : null;

  const initialCreator = await loadLinkedCreator(creatorRef);

  return (
    <DiscoveryPageShell page="search" variant="flush">
      <Suspense fallback={<ThinkwayRouteLoading />}>
        <CreatorSearchWorkspace
          key={initialCreator?.unified_id ?? "browse"}
          initialCreator={initialCreator}
          shortlists={[]}
          campaigns={[]}
          searchTaxonomyTerms={[]}
          initialBriefState={initialBriefState}
          cacheUserId={user?.id ?? null}
        />
      </Suspense>
    </DiscoveryPageShell>
  );
}
