import { isCronPath, isPublicPath } from "@/lib/auth/routes";
import type { RateLimitCategory } from "@/lib/security/rate-limit";

export function isDiscoveryRateLimitPath(pathname: string): boolean {
  const path = pathname.toLowerCase();
  return path === "/discovery" || path.startsWith("/discovery/") ||
    path === "/api/discovery" || path.startsWith("/api/discovery/");
}

/** Public/token routes and service crons retain their pre-auth limits. */
export function usesAuthenticatedRateLimit(pathname: string): boolean {
  return !isPublicPath(pathname) && !isCronPath(pathname);
}

/** Bounded module names: never use resource IDs or query strings as buckets. */
export function rateLimitScope(pathname: string, category: RateLimitCategory): string {
  if (!["navigation", "read", "media", "default", "ingress", "public"].includes(category)) return "";
  const parts = pathname.toLowerCase().split("/").filter(Boolean);
  const family = parts[0] === "api" ? parts[1] : parts[0];
  if (["discovery", "quotations", "shortlists"].includes(family)) return "discovery";
  if (["login", "auth", "creator-invite"].includes(family)) return "authentication";
  if (["health", "ready", "version", "build-info"].includes(family)) return family;
  const modules = ["accounting", "ai", "campaigns", "clients", "creators", "vendors", "reports",
    "settings", "billing", "finance", "collections", "treasury", "operations", "operations-center",
    "admin", "review", "io-approval", "client-portal", "creator-portal", "client-workspace",
    "creator-social", "client-ios", "vendor-ios", "invoices", "rate-cards", "groups", "brands",
    "studio", "planning", "dashboard", "media", "modules", "cron", "webhooks"];
  return modules.includes(family) ? family : "other";
}

export function resolveRateLimitCategory(input: {
  pathname: string;
  method: string;
  isServerAction?: boolean;
}): RateLimitCategory {
  const path = input.pathname.toLowerCase();
  const method = input.method.toUpperCase();
  const mutating = !["GET", "HEAD", "OPTIONS"].includes(method) || !!input.isServerAction;
  const api = path.startsWith("/api/");
  const segments = path.split("/");

  const authSurface = ["/login", "/auth", "/creator-invite", "/io-approval", "/review", "/api/auth", "/api/review"]
    .some(prefix => path === prefix || path.startsWith(`${prefix}/`));
  if (authSurface && mutating) return "auth";

  // Page/RSC reads cannot spend operation budgets, even if Next strips prefetch
  // headers or a business record's slug contains words like import/document.
  if (!api && !mutating) return "navigation";
  if (["/api/health", "/api/ready", "/api/version", "/api/build-info"]
    .some(prefix => path === prefix || path.startsWith(`${prefix}/`))) return "public";

  // Only actual generation consumes the AI budget. Conversation CRUD and saved
  // campaign-object edits are ordinary writes, not model calls.
  if (path === "/api/ai/chat" && mutating) return "ai";

  if (api && (segments.at(-1) === "export" || segments.at(-1) === "document" ||
      segments.at(-1) === "excel" || segments.at(-1) === "report-export" ||
      /\/review-schedule\.(pdf|xlsx|html)$/.test(path))) return "export";

  // Import history GETs, cancellation and settings saves are not uploads/invites.
  // Server Action upload/invite limits live in the exact authorized action.
  if (api && mutating && (path === "/api/discovery/import/files" || segments.at(-1) === "import-preview" ||
      segments.at(-1) === "documents" || segments.at(-1) === "upload")) return "upload";

  if (!mutating && ["/api/creators/avatar", "/api/creators/publication-preview",
    "/api/review/media", "/api/review/brand-logo", "/api/review/share-image"].includes(path)) return "media";

  if (isDiscoveryRateLimitPath(path)) {
    if (!mutating && (path === "/api/discovery/jobs" || path.startsWith("/api/discovery/jobs/") ||
        path === "/api/discovery/import/files" || path === "/api/discovery/acquisition/session")) return "discoveryRead";
    return "discovery";
  }
  return mutating ? "default" : "read";
}

export function rateLimitIdentity(input: {
  ip: string | null;
  userId?: string | null;
  category: RateLimitCategory;
}): string {
  if (input.userId && input.category !== "auth" && input.category !== "public") {
    return `user:${input.userId}`;
  }
  return `ip:${input.ip?.trim() || "unknown"}`;
}
