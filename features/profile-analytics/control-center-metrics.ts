export const PHYLLO_MAX_ALLOCATION = 500;

export type BillingPeriod = {
  id: string;
  starts_at: string;
  ends_at: string;
  allocation: number;
  external_consumed: number;
  accepting_requests: boolean;
};

export type PhylloRequest = {
  id: string;
  state: string;
  platform: string;
  actor_id: string;
  account_id: string | null;
  created_at: string;
};

export function summarizePhylloCredits(allocation: number, used: number | null, held: number | null) {
  if (used == null || !Number.isFinite(used) || used < 0 || allocation < 1) return null;
  // The reservation RPC is authoritative for capacity, including carried-over and external units.
  const verifiedHeld = held != null && held >= 0 && held <= used ? held : null;
  return {
    used, held: verifiedHeld,
    consumed: verifiedHeld == null ? null : used - verifiedHeld,
    remaining: Math.max(0, allocation - used),
    percent: used * 100 / allocation,
  };
}
