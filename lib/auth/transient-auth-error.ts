/** An unavailable Auth service is not proof that a session is invalid. */
export function isTransientAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as { status?: number; name?: string; message?: string };
  return (typeof value.status === "number" && value.status >= 500)
    || value.name === "AuthRetryableFetchError"
    || /fetch failed|network|timeout|ECONNRESET|ENOTFOUND/i.test(value.message ?? "");
}
