import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { consumeRateLimit, RATE_LIMIT_RULES, resetRateLimitStoreForTests } from "./rate-limit";
import { authenticatedRequestGuard, preAuthRequestGuard } from "./request-guard";

function pageRequest(init: { path?: string; method?: string; accept?: string; rsc?: string; prefetch?: string; ip?: string }): NextRequest {
  const headers = new Headers({ "x-forwarded-for": init.ip ?? "203.0.113.50" });
  if (init.accept) headers.set("accept", init.accept);
  if (init.rsc) headers.set("rsc", init.rsc);
  if (init.prefetch) headers.set("next-router-prefetch", init.prefetch);
  return new NextRequest(`https://dev.thinkwaymedia.com${init.path ?? "/billing"}`, { method: init.method ?? "GET", headers });
}
function rateOn(request: NextRequest): { remaining: number; limit: number } | null {
  return (request as NextRequest & { __rateLimit?: { remaining: number; limit: number } }).__rateLimit ?? null;
}

test("page document and RSC 429s remain HTML; API 429s remain JSON", async () => {
  resetRateLimitStoreForTests();
  for (let i = 0; i < RATE_LIMIT_RULES.navigation.max; i++) {
    assert.equal(authenticatedRequestGuard(pageRequest({ path: "/campaigns" }), "a"), null);
  }
  for (const accept of ["text/html", "text/x-component"]) {
    const blocked = authenticatedRequestGuard(pageRequest({ path: "/campaigns", accept }), "a");
    assert.equal(blocked?.status, 429);
    assert.match(blocked!.headers.get("content-type")!, /text\/html/);
    assert.match(await blocked!.text(), /Too many requests/);
  }
  for (let i = 0; i < RATE_LIMIT_RULES.read.max; i++) {
    assert.equal(authenticatedRequestGuard(pageRequest({ path: "/api/campaigns/x" }), "a"), null);
  }
  const blocked = authenticatedRequestGuard(pageRequest({ path: "/api/campaigns/x", accept: "text/x-component" }), "a");
  assert.equal(blocked?.status, 429);
  assert.equal((await blocked!.json()).category, "read");
});

test("background reads cannot block navigation, writes, another module, or another verified user", () => {
  resetRateLimitStoreForTests();
  for (let i = 0; i < RATE_LIMIT_RULES.read.max; i++) {
    const request = pageRequest({ path: "/api/campaigns/campaign-1/publications" });
    assert.equal(preAuthRequestGuard(request), null);
    assert.equal(authenticatedRequestGuard(request, "a"), null);
  }
  const blocked = pageRequest({ path: "/api/campaigns/campaign-2/publications" });
  blocked.headers.set("x-user-id", "forged-user");
  assert.equal(authenticatedRequestGuard(blocked, "a")?.status, 429);
  for (const path of ["/campaigns/campaign-1", "/billing", "/settings/users", "/api/accounting/reports"]) {
    const request = pageRequest({ path, prefetch: "1", rsc: "1" });
    assert.equal(preAuthRequestGuard(request), null);
    assert.equal(authenticatedRequestGuard(request, "a"), null);
  }
  assert.equal(authenticatedRequestGuard(pageRequest({ path: "/campaigns/campaign-1", method: "POST" }), "a"), null);
  assert.equal(authenticatedRequestGuard(blocked, "b"), null);
});

test("avatar/media requests do not exhaust creator data or exports", () => {
  resetRateLimitStoreForTests();
  for (let i = 0; i < 200; i++) {
    assert.equal(authenticatedRequestGuard(pageRequest({ path: "/api/creators/avatar" }), "a"), null);
  }
  const data = pageRequest({ path: "/api/creators/creator-1/profile" });
  assert.equal(authenticatedRequestGuard(data, "a"), null);
  assert.equal(rateOn(data)?.remaining, RATE_LIMIT_RULES.read.max - 1);
  assert.equal(authenticatedRequestGuard(pageRequest({ path: "/api/invoices/invoice-1/document" }), "a"), null);
});

test("upload and invitation exhaustion does not block history, pages or settings saves", () => {
  resetRateLimitStoreForTests();
  for (const category of ["upload", "invite"] as const) {
    for (let i = 0; i < RATE_LIMIT_RULES[category].max; i++) consumeRateLimit({ category, identity: "user:a" });
    assert.equal(consumeRateLimit({ category, identity: "user:a" }).allowed, false);
  }
  for (const path of ["/discovery/import", "/api/discovery/import/files", "/settings/users", "/api/clients/client-1/documents"]) {
    assert.equal(authenticatedRequestGuard(pageRequest({ path }), "a"), null);
  }
  assert.equal(authenticatedRequestGuard(pageRequest({ path: "/settings/roles", method: "POST" }), "a"), null);
  assert.equal(authenticatedRequestGuard(pageRequest({ path: "/api/clients/client-1/documents", method: "POST" }), "a")?.status, 429);
  assert.equal(authenticatedRequestGuard(pageRequest({ path: "/api/clients/client-1/documents", method: "POST" }), "b"), null);
});

test("AI chat exhaustion does not block conversation reads, renaming, or campaign-object writes", () => {
  resetRateLimitStoreForTests();
  for (let i = 0; i < RATE_LIMIT_RULES.ai.max; i++) {
    assert.equal(authenticatedRequestGuard(pageRequest({ path: "/api/ai/chat", method: "POST" }), "a"), null);
  }
  assert.equal(authenticatedRequestGuard(pageRequest({ path: "/api/ai/chat", method: "POST" }), "a")?.status, 429);
  for (const [path, method] of [["/api/ai/conversations", "GET"], ["/api/ai/conversations/c", "PATCH"], ["/api/ai/campaign-objects/c/lifecycle", "PATCH"]]) {
    assert.equal(authenticatedRequestGuard(pageRequest({ path, method }), "a"), null);
  }
});

test("public auth remains IP limited, token routes are not double charged, and CSRF remains enforced", () => {
  resetRateLimitStoreForTests();
  for (let i = 0; i < RATE_LIMIT_RULES.auth.max; i++) {
    const request = pageRequest({ path: "/login", method: "POST" });
    request.headers.set("origin", "https://dev.thinkwaymedia.com");
    assert.equal(preAuthRequestGuard(request), null);
    assert.equal(authenticatedRequestGuard(request, "a"), null);
  }
  const login = pageRequest({ path: "/login", method: "POST" });
  login.headers.set("origin", "https://dev.thinkwaymedia.com");
  assert.equal(preAuthRequestGuard(login)?.status, 429);
  assert.equal(preAuthRequestGuard(pageRequest({ path: "/login" })), null);
  const csrf = pageRequest({ path: "/api/accounting/journals", method: "POST" });
  csrf.headers.set("origin", "https://attacker.example");
  assert.equal(preAuthRequestGuard(csrf)?.status, 403);
  for (const path of ["/api/review/quotation", "/api/campaigns/c/review-schedule.pdf", "/api/cron/finance-mail"]) {
    const request = pageRequest({ path });
    assert.equal(authenticatedRequestGuard(request, "a"), null);
    assert.equal(rateOn(request), null);
  }
});
test("exhausted Discovery searches cannot block quotation previews or another user on the same IP", () => {
  resetRateLimitStoreForTests();
  for (let i = 0; i < RATE_LIMIT_RULES.discovery.max; i++) {
    const request = pageRequest({ path: "/api/discovery/search" });
    assert.equal(preAuthRequestGuard(request), null);
    assert.equal(authenticatedRequestGuard(request, "user-a"), null);
  }
  const blocked = authenticatedRequestGuard(pageRequest({ path: "/api/discovery/search" }), "user-a");
  assert.equal(blocked?.status, 429);
  assert.ok(Number(blocked?.headers.get("Retry-After")) > 0);
  assert.equal(authenticatedRequestGuard(pageRequest({ path: "/api/discovery/search" }), "user-b"), null);
  // Reproduce more than the old 60/min cap, with no prefetch/RSC headers:
  // Next.js may strip those headers before Proxy sees the request.
  for (let i = 0; i < 80; i++) {
    const request = pageRequest({ path: "/discovery/quotations/quote-1/preview", accept: "text/html" });
    assert.equal(preAuthRequestGuard(request), null);
    assert.equal(authenticatedRequestGuard(request, "user-a"), null);
    assert.equal(rateOn(request)?.limit, RATE_LIMIT_RULES.navigation.max);
  }
});

test("Discovery polling and navigation do not spend search budgets", () => {
  resetRateLimitStoreForTests();
  for (let i = 0; i < 80; i++) {
    for (const path of ["/api/discovery/jobs/job-1", "/discovery/shortlists/list-1/preview"]) {
      const request = pageRequest({ path, rsc: "1", prefetch: "1" });
      assert.equal(preAuthRequestGuard(request), null);
      assert.equal(authenticatedRequestGuard(request, "user-a"), null);
    }
  }
  const search = pageRequest({ path: "/api/discovery/search" });
  assert.equal(authenticatedRequestGuard(search, "user-a"), null);
  assert.equal(rateOn(search)?.remaining, RATE_LIMIT_RULES.discovery.max - 1);
});

test("Discovery exports retain a separate strict limit without blocking preview", () => {
  resetRateLimitStoreForTests();
  for (let i = 0; i < RATE_LIMIT_RULES.export.max; i++) {
    assert.equal(authenticatedRequestGuard(pageRequest({ path: "/api/discovery/compare/document" }), "user-a"), null);
  }
  assert.equal(authenticatedRequestGuard(pageRequest({ path: "/api/discovery/compare/document" }), "user-a")?.status, 429);
  assert.equal(authenticatedRequestGuard(pageRequest({ path: "/discovery/compare" }), "user-a"), null);
});

test("Discovery navigation and pre-auth ingress remain bounded", () => {
  resetRateLimitStoreForTests();
  for (let i = 0; i < RATE_LIMIT_RULES.navigation.max; i++) {
    assert.equal(authenticatedRequestGuard(pageRequest({ path: "/discovery/shortlists" }), "user-a"), null);
  }
  assert.equal(authenticatedRequestGuard(pageRequest({ path: "/discovery/shortlists" }), "user-a")?.status, 429);
  for (let i = 0; i < RATE_LIMIT_RULES.ingress.max; i++) {
    assert.equal(preAuthRequestGuard(pageRequest({ path: "/api/discovery/search" })), null);
  }
  assert.equal(preAuthRequestGuard(pageRequest({ path: "/api/discovery/search" }))?.status, 429);
});

test("Discovery mutations retain CSRF protection and cannot become navigation via prefetch headers", () => {
  resetRateLimitStoreForTests();
  const request = pageRequest({ path: "/discovery/shortlists/list-1", method: "POST", prefetch: "1" });
  request.headers.set("next-action", "test-action");
  request.headers.set("origin", "https://attacker.example");
  assert.equal(preAuthRequestGuard(request)?.status, 403);
  assert.equal(authenticatedRequestGuard(request, "user-a"), null);
  assert.equal(rateOn(request)?.limit, RATE_LIMIT_RULES.discovery.max);
});
