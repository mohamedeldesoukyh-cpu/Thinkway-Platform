import type { InfluencerAssignmentProfile } from "./types";
import type { PlatformSelectionState } from "./components/platform-account-selector";

/** A replacement starts a new scope; the user selects its accounts and deliverables. */
export function replacementPlatformSelections(profile: InfluencerAssignmentProfile): PlatformSelectionState[] {
  return profile.platforms.map(account => {
    return { account_id: account.id, platform: account.platform, handle: account.handle, profile_url: account.profile_url,
      follower_count: account.follower_count, engagement_rate: account.engagement_rate, audience_country: account.audience_country,
      deliverables: [], selected: false };
  });
}
