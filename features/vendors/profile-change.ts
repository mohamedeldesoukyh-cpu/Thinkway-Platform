export const CREATOR_PROFILE_CHANGED = 'vendor-profile-saved';

/** One notification for profile, bank and invoice entry points, in this tab and others. */
export function notifyCreatorProfileChanged(creatorId: string) {
  window.dispatchEvent(new CustomEvent(CREATOR_PROFILE_CHANGED, { detail: { creatorId } }));
  try {
    const channel = new BroadcastChannel(CREATOR_PROFILE_CHANGED);
    channel.postMessage({ creatorId });
    channel.close();
  } catch { /* Focus remains a fallback when cross-tab messaging is unavailable. */ }
}
