import type { SupabaseClient } from "@supabase/supabase-js";

import { logMetricsQueueEvent } from "@/lib/performance/metrics-collector/metrics-queue-log";
import {
  markPublicationRefreshStatus,
  writeSyncLog,
} from "@/lib/performance/metrics-collector/persist";

const DEFAULT_MAX_ATTEMPTS = 3;
const STALLED_JOB_FAILURE_PATTERN = /stalled more than allowable limit/i;

/** EventEmitter does not await listeners; consume every reporting rejection. */
export function reportPublicationMetricsJobFailure(
  supabase: SupabaseClient,
  input: Parameters<typeof handlePublicationMetricsJobFailure>[1]
): void {
  void handlePublicationMetricsJobFailure(supabase, input).catch((error: unknown) => {
    console.error("[publication-metrics] failure reporting failed", {
      publicationId: input.publicationId,
      jobId: input.jobId,
      jobError: input.error,
      error: error instanceof Error ? error.message : String(error),
    });
  });
}

export function isMetricsJobAttemptsExhausted(
  attemptsMade: number,
  maxAttempts = DEFAULT_MAX_ATTEMPTS
): boolean {
  return attemptsMade >= maxAttempts;
}

/** BullMQ stalled jobs land in failed with attemptsMade=1 — still terminal for DB status. */
export function isTerminalMetricsJobFailure(
  error: string,
  attemptsMade: number,
  maxAttempts = DEFAULT_MAX_ATTEMPTS
): boolean {
  if (STALLED_JOB_FAILURE_PATTERN.test(error)) return true;
  return isMetricsJobAttemptsExhausted(attemptsMade, maxAttempts);
}

export async function handlePublicationMetricsJobFailure(
  supabase: SupabaseClient,
  input: {
    publicationId: string;
    campaignHeaderId: string;
    triggeredBy: string;
    jobId?: string | null;
    attemptsMade: number;
    maxAttempts?: number;
    error: string;
    provider?: string | null;
  }
): Promise<boolean> {
  const maxAttempts = input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  if (!isTerminalMetricsJobFailure(input.error, input.attemptsMade, maxAttempts)) {
    return false;
  }

  logMetricsQueueEvent("JOB_FAILED", {
    publicationId: input.publicationId,
    jobId: input.jobId,
    provider: input.provider ?? null,
    status: "failed",
    attemptsMade: input.attemptsMade,
    error: input.error,
  });

  // A posted assignment can reject even a status-only update. Preserve that
  // lock, but still record the original job failure in the separate sync log.
  let statusUpdateError: string | null = null;
  try {
    await markPublicationRefreshStatus(supabase, {
      publicationId: input.publicationId,
      campaignHeaderId: input.campaignHeaderId,
      status: "failed",
    });
  } catch (error) {
    statusUpdateError = error instanceof Error ? error.message : String(error);
    console.error("[publication-metrics] failed to persist terminal job status", {
      publicationId: input.publicationId,
      jobId: input.jobId,
      error: statusUpdateError,
    });
  }

  await writeSyncLog(supabase, {
    publicationId: input.publicationId,
    campaignHeaderId: input.campaignHeaderId,
    provider: "manual",
    attemptOrder: 0,
    status: "failed",
    message: `Metrics collection job failed after ${input.attemptsMade} attempt(s).`,
    errorCode: "job_exhausted",
    error: input.error,
    triggeredBy: input.triggeredBy,
    completed: true,
    responseSummary: {
      jobId: input.jobId ?? null,
      attemptsMade: input.attemptsMade,
      maxAttempts,
      provider: input.provider ?? null,
      statusUpdateError,
    },
  });

  return true;
}
