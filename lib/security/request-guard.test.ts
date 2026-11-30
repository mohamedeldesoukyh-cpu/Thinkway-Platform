import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";

import { RATE_LIMIT_RULES, resetRateLimitStoreForTests } from "./rate-limit";
import { authenticatedDiscoveryRequestGuard, preAuthRequestGuard } from "./request-guard";

const DEFAULT_MAX = RATE_LIMIT_RULES.default.max;

function pageRequest(init: {
  path?: string;
  method?: string;
  accept?: string;
  rsc?: string;
  prefetch?: string;
  ip?: string;
}): NextRequest {
  const headers = new Headers();
  headers.set("x-forwarded-for", init.ip ?? "203.0.113.50");
  if (init.accept) headers.set("accept", init.accept);
  if (init.rsc) headers.set("rsc", init.rsc);
  if (init.prefetch) headers.set("next-router-prefetch", init.prefetch);
  return new NextRequest(`https://dev.thinkwaymedia.com${init.path ?? "/billing"}`, {
    method: init.method ?? "GET",
    headers,
  });
}

function rateOn(request: NextRequest): { remaining: number; limit: number } | null {
  const rate = (
    request as NextRequest & {
      __rateLimit?: { remaining: number; limit: number };
    }
  ).__rateLimit;
  return rate ? { remaining: rate.remaining, limit: rate.limit } : null;
}

test("page RSC GET 429 is HTML, never JSON", async () => {
  resetRateLimitStoreForTests();
  const ip = "203.0.113.51";
  for (let i = 0; i < DEFAULT_MAX; i += 1) {
    const allowed = preAuthRequestGuard(
      pageRequest({ ip, path: "/campaigns", accept: "text/html" })
    );
    assert.equal(allowed, null);
  }

  const rsc = preAuthRequestGuard(
    pageRequest({
      ip,
      path: "/campaigns",
      accept: "text/x-component",
      rsc: "1",
    })
  );
  assert.ok(rsc);
  assert.equal(rsc.status, 429);
  assert.match(rsc.headers.get("content-type") ?? "", /text\/html/);
  const html = await rsc.text();
  assert.match(html, /Too many requests/);
  assert.doesNotMatch(html, /rate_limit_exceeded/);
});

test("document GET 429 stays the existing HTML page", async () => {
  resetRateLimitStoreForTests();
  const ip = "203.0.113.52";
  for (let i = 0; i < DEFAULT_MAX; i += 1) {
    assert.equal(
      preAuthRequestGuard(pageRequest({ ip, path: "/campaigns", accept: "text/html" })),
      null
    );
  }

  const blocked = preAuthRequestGuard(
    pageRequest({ ip, path: "/campaigns", accept: "text/html" })
  );
  assert.ok(blocked);
  assert.equal(blocked.status, 429);
  assert.match(blocked.headers.get("content-type") ?? "", /text\/html/);
  assert.match(await blocked.text(), /Too many requests/);
});

test("API 429 remains JSON even with RSC Accept", async () => {
  resetRateLimitStoreForTests();
  const ip = "203.0.113.53";
  for (let i = 0; i < DEFAULT_MAX; i += 1) {
    assert.equal(
      preAuthRequestGuard(
        pageRequest({ ip, path: "/api/campaigns/x", accept: "application/json" })
      ),
      null
    );
  }

  const blocked = preAuthRequestGuard(
    pageRequest({
      ip,
      path: "/api/campaigns/x",
      accept: "text/x-component",
      rsc: "1",
    })
  );
  assert.ok(blocked);
  assert.equal(blocked.status, 429);
  assert.match(blocked.headers.get("content-type") ?? "", /application\/json/);
  const body = (await blocked.json()) as { error: string; category: string };
  assert.equal(body.error, "rate_limit_exceeded");
  assert.equal(body.category, "default");
});

test("Next-Router-Prefetch GET pages do not consume the default bucket", () => {
  resetRateLimitStoreForTests();
  const ip = "203.0.113.54";

  for (let i = 0; i < 8; i += 1) {
    const prefetch = pageRequest({
      ip,
      path: "/billing",
      accept: "text/x-component",
      rsc: "1",
      prefetch: "1",
    });
    assert.equal(preAuthRequestGuard(prefetch), null);
    assert.equal(rateOn(prefetch), null);
  }

  const real = pageRequest({ ip, path: "/billing", accept: "text/html" });
  assert.equal(preAuthRequestGuard(real), null);
  const consumed = rateOn(real);
  assert.ok(consumed);
  assert.equal(consumed.limit, DEFAULT_MAX);
  assert.equal(consumed.remaining, DEFAULT_MAX - 1);
});

test("API prefetch still consumes the default bucket", () => {
  resetRateLimitStoreForTests();
  const ip = "203.0.113.55";
  const prefetch = pageRequest({
    ip,
    path: "/api/campaigns/x",
    accept: "application/json",
    prefetch: "1",
  });
  assert.equal(preAuthRequestGuard(prefetch), null);
  const consumed = rateOn(prefetch);
  assert.ok(consumed);
  assert.equal(consumed.remaining, DEFAULT_MAX - 1);
});

test("exhausted Discovery searches cannot block quotation previews or another user on the same IP", () => {
  resetRateLimitStoreForTests();
  for (let i = 0; i < RATE_LIMIT_RULES.discovery.max; i++) {
    const request = pageRequest({ path: "/api/discovery/search" });
    assert.equal(preAuthRequestGuard(request), null);
    assert.equal(authenticatedDiscoveryRequestGuard(request, "user-a"), null);
  }
  const blocked = authenticatedDiscoveryRequestGuard(pageRequest({ path: "/api/discovery/search" }), "user-a");
  assert.equal(blocked?.status, 429);
  assert.ok(Number(blocked?.headers.get("Retry-After")) > 0);
  assert.equal(authenticatedDiscoveryRequestGuard(pageRequest({ path: "/api/discovery/search" }), "user-b"), null);
  // Reproduce more than the old 60/min cap, with no prefetch/RSC headers:
  // Next.js may strip those headers before Proxy sees the request.
  for (let i = 0; i < 80; i++) {
    const request = pageRequest({ path: "/discovery/quotations/quote-1/preview", accept: "text/html" });
    assert.equal(preAuthRequestGuard(request), null);
    assert.equal(authenticatedDiscoveryRequestGuard(request, "user-a"), null);
    assert.equal(rateOn(request)?.limit, RATE_LIMIT_RULES.navigation.max);
  }
});

test("Discovery polling and navigation do not spend search budgets", () => {
  resetRateLimitStoreForTests();
  for (let i = 0; i < 80; i++) {
    for (const path of ["/api/discovery/jobs/job-1", "/discovery/shortlists/list-1/preview"]) {
      const request = pageRequest({ path, rsc: "1", prefetch: "1" });
      assert.equal(preAuthRequestGuard(request), null);
      assert.equal(authenticatedDiscoveryRequestGuard(request, "user-a"), null);
    }
  }
  const search = pageRequest({ path: "/api/discovery/search" });
  assert.equal(authenticatedDiscoveryRequestGuard(search, "user-a"), null);
  assert.equal(rateOn(search)?.remaining, RATE_LIMIT_RULES.discovery.max - 1);
});

test("Discovery exports retain a separate strict limit without blocking preview", () => {
  resetRateLimitStoreForTests();
  for (let i = 0; i < RATE_LIMIT_RULES.export.max; i++) {
    assert.equal(authenticatedDiscoveryRequestGuard(pageRequest({ path: "/api/discovery/compare/document" }), "user-a"), null);
  }
  assert.equal(authenticatedDiscoveryRequestGuard(pageRequest({ path: "/api/discovery/compare/document" }), "user-a")?.status, 429);
  assert.equal(authenticatedDiscoveryRequestGuard(pageRequest({ path: "/discovery/compare" }), "user-a"), null);
});

test("Discovery navigation and pre-auth ingress remain bounded", () => {
  resetRateLimitStoreForTests();
  for (let i = 0; i < RATE_LIMIT_RULES.navigation.max; i++) {
    assert.equal(authenticatedDiscoveryRequestGuard(pageRequest({ path: "/discovery/shortlists" }), "user-a"), null);
  }
  assert.equal(authenticatedDiscoveryRequestGuard(pageRequest({ path: "/discovery/shortlists" }), "user-a")?.status, 429);
  for (let i = 0; i < RATE_LIMIT_RULES.discoveryIngress.max; i++) {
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
  assert.equal(authenticatedDiscoveryRequestGuard(request, "user-a"), null);
  assert.equal(rateOn(request)?.limit, RATE_LIMIT_RULES.discovery.max);
});
