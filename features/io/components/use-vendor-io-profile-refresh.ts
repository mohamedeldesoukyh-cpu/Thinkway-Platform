"use client";
import { useEffect, useRef } from 'react';
import { CREATOR_PROFILE_CHANGED } from '@/features/vendors/profile-change';
import type { VendorIoRow } from '@/features/io/types';
import { useRefreshCampaignAfterOperationalMutation } from '@/features/campaigns/hooks/campaign-operational-refresh';

/** Profile edits can occur in another tab; reload server readiness, never guess it. */
export function useVendorIoProfileRefresh(rows: VendorIoRow[]) {
  const refresh = useRefreshCampaignAfterOperationalMutation();
  const current = useRef({ rows, refresh });
  useEffect(() => { current.current = { rows, refresh }; }, [rows, refresh]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const reload = () => { clearTimeout(timer); timer = setTimeout(() => current.current.refresh(), 150); };
    let channel: BroadcastChannel | null = null;
    try { if (typeof BroadcastChannel !== 'undefined') channel = new BroadcastChannel('vendor-profile-saved'); } catch { /* Window focus remains the fallback. */ }
    if (channel) channel.onmessage = event => {
      if (current.current.rows.some(row => row.influencer_id === event.data?.creatorId)) reload();
    };
    const sameTab = (event: Event) => {
      if (current.current.rows.some(row => row.influencer_id === (event as CustomEvent).detail?.creatorId)) reload();
    };
    window.addEventListener(CREATOR_PROFILE_CHANGED, sameTab);
    window.addEventListener('focus', reload);
    return () => { clearTimeout(timer); channel?.close(); window.removeEventListener('focus', reload); window.removeEventListener(CREATOR_PROFILE_CHANGED, sameTab); };
  }, []);
}
