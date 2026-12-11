const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && uuidPattern.test(value);

export function analyticsConfig() {
  const environment = process.env.PHYLLO_ENVIRONMENT === "production" ? "production" : "staging";
  const clientId = process.env.PHYLLO_CLIENT_ID;
  const secret = process.env.PHYLLO_CLIENT_SECRET;
  const enabled = process.env.PHYLLO_GENERATION_ENABLED === "true"
    && process.env.PHYLLO_BILLING_AND_RETENTION_VERIFIED === "true"
    && (environment === "production" || process.env.VERCEL_ENV !== "production")
    && Boolean(clientId && secret);
  return {
    environment, clientId, secret, enabled,
    baseUrl: environment === "production" ? "https://api.insightiq.ai" : "https://api.staging.insightiq.ai",
  };
}

export function workPlatformId(platform: string) {
  if (!["instagram", "tiktok", "youtube", "twitch", "snapchat", "rednote"].includes(platform.toLowerCase())) return null;
  try {
    const value: unknown = JSON.parse(process.env.PHYLLO_WORK_PLATFORM_IDS ?? "{}")[platform.toLowerCase()];
    return isUuid(value) ? value.toLowerCase() : null;
  } catch {
    return null;
  }
}
