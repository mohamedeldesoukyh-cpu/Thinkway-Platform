export type BoostingDeliverable = { deliverable_type: string; platform?: string | null; quantity: number; metadata?: Record<string, unknown> | null };

export function usageRightsText(value?: string | null): string {
  return value?.trim() || 'No usage rights';
}

/** Only recorded boosting scope is used; no duration or permission is inferred. */
export function boostingFromDeliverables(deliverables: BoostingDeliverable[]): string {
  const labels: Record<string, string> = { instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', youtube: 'YouTube', snapchat: 'Snapchat' };
  const entries = deliverables.filter(d => d.deliverable_type === 'boosting' && Number(d.quantity) > 0);
  if (!entries.length) return 'No boosting';
  return entries.map(d => `${Number(d.quantity)} × Boosting${d.platform ? ` · ${labels[d.platform] ?? d.platform}` : ''}`).join('\n');
}

export function boostingText(override: string | null | undefined, deliverables: BoostingDeliverable[]): string {
  return override?.trim() || boostingFromDeliverables(deliverables);
}
