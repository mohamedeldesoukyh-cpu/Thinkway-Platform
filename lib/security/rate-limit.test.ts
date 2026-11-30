import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync } from "node:fs";
import path from "node:path";

import {
  consumeRateLimit,
  RATE_LIMIT_RULES,
  rateLimitExceededBody,
  resetRateLimitStoreForTests,
} from "./rate-limit";
import { rateLimitScope, resolveRateLimitCategory, usesAuthenticatedRateLimit } from "./rate-limit-policy";

test("resolveRateLimitCategory maps endpoint families", () => {
  assert.equal(resolveRateLimitCategory({ pathname: "/login", method: "POST" }), "auth");
  assert.equal(
    resolveRateLimitCategory({ pathname: "/creator-invite", method: "POST", isServerAction: true }),
    "auth"
  );
  assert.equal(resolveRateLimitCategory({ pathname: "/creator-invite", method: "GET" }), "navigation");
  assert.equal(
    resolveRateLimitCategory({ pathname: "/auth/mfa", method: "POST", isServerAction: true }),
    "auth"
  );
  // Login / MFA page GETs must not share the tight auth mutation budget.
  assert.equal(resolveRateLimitCategory({ pathname: "/login", method: "GET" }), "navigation");
  assert.equal(resolveRateLimitCategory({ pathname: "/auth/mfa", method: "GET" }), "navigation");
  assert.equal(resolveRateLimitCategory({ pathname: "/auth/mfa/enroll", method: "GET" }), "navigation");
  assert.equal(resolveRateLimitCategory({ pathname: "/api/ai/chat", method: "POST" }), "ai");
  // Conversation reads and Studio page navigations must not share the AI mutation budget.
  assert.equal(
    resolveRateLimitCategory({ pathname: "/api/ai/conversations", method: "GET" }),
    "read"
  );
  assert.equal(
    resolveRateLimitCategory({ pathname: "/ai/conv-123", method: "GET" }),
    "navigation"
  );
  assert.equal(
    resolveRateLimitCategory({ pathname: "/api/discovery/search", method: "GET" }),
    "discovery"
  );
  assert.equal(
    resolveRateLimitCategory({
      pathname: "/api/clients/x/documents",
      method: "POST",
    }),
    "upload"
  );
  assert.equal(
    resolveRateLimitCategory({
      pathname: "/settings/users",
      method: "POST",
      isServerAction: true,
    }),
    "default"
  );
  assert.equal(resolveRateLimitCategory({ pathname: "/api/health", method: "GET" }), "public");
  assert.equal(
    resolveRateLimitCategory({ pathname: "/api/quotations/1/export", method: "GET" }),
    "export"
  );
});

test("consumeRateLimit enforces category max and returns 429 payload shape", () => {
  resetRateLimitStoreForTests();
  const rules = {
    ...RATE_LIMIT_RULES,
    auth: { windowMs: 60_000, max: 2 },
    ai: { windowMs: 60_000, max: 10 },
    upload: { windowMs: 60_000, max: 10 },
    discovery: { windowMs: 60_000, max: 10 },
    public: { windowMs: 60_000, max: 10 },
    invite: { windowMs: 60_000, max: 10 },
    export: { windowMs: 60_000, max: 10 },
    default: { windowMs: 60_000, max: 10 },
  } as const;

  const first = consumeRateLimit({
    category: "auth",
    identity: "ip:1.1.1.1",
    rules,
  });
  const second = consumeRateLimit({
    category: "auth",
    identity: "ip:1.1.1.1",
    rules,
  });
  const third = consumeRateLimit({
    category: "auth",
    identity: "ip:1.1.1.1",
    rules,
  });

  assert.equal(first.allowed, true);
  assert.equal(second.allowed, true);
  assert.equal(third.allowed, false);
  assert.equal(third.remaining, 0);

  const body = rateLimitExceededBody(third);
  assert.equal(body.error, "rate_limit_exceeded");
  assert.equal(body.category, "auth");
  assert.ok(body.retryAfterSec >= 1);
});

test("Discovery page loads, actions, polling, and generated documents have distinct budgets", () => {
  for (const pathname of ["/discovery", "/discovery/search", "/discovery/import", "/discovery/quotations/q/preview", "/discovery/shortlists/s/preview"]) {
    assert.equal(resolveRateLimitCategory({ pathname, method: "GET" }), "navigation");
    assert.equal(resolveRateLimitCategory({ pathname, method: "HEAD" }), "navigation");
  }
  assert.equal(resolveRateLimitCategory({ pathname: "/discovery/shortlists/s", method: "POST", isServerAction: true }), "discovery");
  assert.equal(resolveRateLimitCategory({ pathname: "/api/discovery/jobs/j", method: "GET" }), "discoveryRead");
  assert.equal(resolveRateLimitCategory({ pathname: "/api/discovery/jobs", method: "POST" }), "discovery");
  assert.equal(resolveRateLimitCategory({ pathname: "/api/discovery/compare/document", method: "GET" }), "export");
  assert.equal(resolveRateLimitCategory({ pathname: "/api/discovery/import/files", method: "POST" }), "upload");
  assert.equal(resolveRateLimitCategory({ pathname: "/discovery-other", method: "GET" }), "navigation");
});

test("every application page uses navigation rather than an operation budget", () => {
  const app = path.join(process.cwd(), "app");
  let pages = 0;
  for (const entry of readdirSync(app, { recursive: true, encoding: "utf8" })) {
    if (!/(^|[\\/])page\.tsx$/.test(entry)) continue;
    const route = "/" + entry.split(/[\\/]/).slice(0, -1)
      .filter(segment => !segment.startsWith("(") && !segment.startsWith("@"))
      .map(segment => segment.startsWith("[") ? "fixture" : segment).join("/");
    assert.equal(resolveRateLimitCategory({ pathname: route, method: "GET" }), "navigation", route);
    pages++;
  }
  assert.ok(pages > 100, "audit must include the complete app route tree");
});

test("representative platform API operations keep the appropriate protection", () => {
  const cases = [
    ["/api/clients/c/documents", "GET", "read"],
    ["/api/clients/c/documents", "POST", "upload"],
    ["/api/rate-cards/import-preview", "POST", "upload"],
    ["/api/accounting/assistant/documents", "POST", "upload"],
    ["/api/discovery/import/files", "GET", "discoveryRead"],
    ["/api/invoices/i/document", "GET", "export"],
    ["/api/reports/pnl/document", "GET", "export"],
    ["/api/accounting/report-export", "GET", "export"],
    ["/api/rate-cards/r/excel", "GET", "export"],
    ["/api/campaigns/c/review-schedule.pdf", "GET", "export"],
    ["/api/creators/avatar", "GET", "media"],
    ["/api/review/media", "GET", "media"],
    ["/api/ai/conversations/c", "PATCH", "default"],
    ["/api/accounting/journals", "POST", "default"],
    ["/settings/email", "POST", "default"],
    ["/api/campaigns/export/publications", "GET", "read"],
    ["/api/campaigns/import/publications", "POST", "default"],
  ];
  for (const [pathname, method, expected] of cases) {
    assert.equal(resolveRateLimitCategory({ pathname, method }), expected, `${method} ${pathname}`);
  }
});

test("verified-user protection excludes public/token routes and service crons", () => {
  for (const route of ["/login", "/auth/mfa", "/creator-invite", "/io-approval/token", "/review/token",
    "/api/review/content", "/api/webhooks/finance-mail", "/api/cron/finance-mail", "/api/version",
    "/api/campaigns/c/review-schedule.xlsx"]) assert.equal(usesAuthenticatedRateLimit(route), false, route);
  for (const route of ["/campaigns", "/billing", "/settings/users", "/api/accounting/reports", "/creator-portal"])
    assert.equal(usesAuthenticatedRateLimit(route), true, route);
});

test("module scopes are bounded and cannot be bypassed with changing resource IDs", () => {
  assert.equal(rateLimitScope("/api/campaigns/a/publications", "read"), rateLimitScope("/api/campaigns/b/publications", "read"));
  assert.equal(rateLimitScope("/api/arbitrary-one/a", "ingress"), "other");
  assert.equal(rateLimitScope("/api/arbitrary-two/b", "ingress"), "other");
  assert.notEqual(rateLimitScope("/api/accounting/reports", "read"), rateLimitScope("/api/campaigns/a/publications", "read"));
  assert.equal(rateLimitScope("/api/invoices/a/document", "export"), "");
});
