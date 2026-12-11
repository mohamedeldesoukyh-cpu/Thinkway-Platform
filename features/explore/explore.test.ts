import assert from "node:assert/strict";
import { test } from "node:test";
import { moduleHome, NO_MODULES } from "../../lib/auth/module-access";
import { authorizeWorkspacePath } from "../../lib/security/workspace-auth";
import { exploreCookie, guideStep, mediaEntryDestination } from "./preferences";
import { destinations } from "./destinations";
import catalog from "./catalog.json";
import { readFileSync } from "node:fs";

test("Media entry preserves module choice and Accounting landing", () => {
  assert.equal(moduleHome({ ...NO_MODULES, media: true }), "/media/entry");
  assert.equal(moduleHome({ ...NO_MODULES, media: true, accounting: true }), "/modules");
  assert.equal(moduleHome({ ...NO_MODULES, accounting: true }), "/accounting");
  assert.equal(moduleHome(NO_MODULES), "/modules");
});
test("first visit, opted-in return, and corrupt preference show Explore; visited enters workspace", () => {
  for (const value of [undefined, "always", "unknown", ""]) assert.equal(mediaEntryDestination(value), "/explore?welcome=1");
  assert.equal(mediaEntryDestination("visited"), "/media");
  assert.notEqual(exploreCookie("user-a"), exploreCookie("user-b"));
});
test("guides and entry are inaccessible to both portal actors and anonymous actors", () => {
  for (const path of ["/explore", "/explore/creator-analytics", "/media/entry"]) {
    for (const actor of ["creator_portal", "client_portal", "anonymous"] as const) assert.equal(authorizeWorkspacePath(path, actor).allowed, false);
    assert.equal(authorizeWorkspacePath(path, "internal").allowed, true);
  }
});
test("step URLs tolerate invalid, fractional, negative and out-of-range input", () => {
  for (const value of [undefined, "NaN", "0", "-1", "2.5", "999", "Infinity"]) assert.equal(guideStep(value, 4), 0);
  assert.equal(guideStep("4", 4), 3);
});
test("each bilingual feature has a real safe destination and no private screenshots or executable markup", () => {
  assert.equal(catalog.en.length, 8);
  assert.deepEqual(catalog.en.map(f => f.id), catalog.ar.map(f => f.id));
  assert.equal(new Set(catalog.en.map(f => f.slug)).size, 8);
  for (const lang of [catalog.en, catalog.ar]) for (const f of lang) {
    assert.match(destinations[f.id].href, /^\/(discovery|studio|campaigns|reports|billing)(\/|$)/);
    assert.doesNotMatch(destinations[f.id].href, /\[|#|https?:/);
    assert.ok(destinations[f.id].permissions.length > 0);
    assert.ok(f.steps.length >= 4);
    assert.match(f.preview, /^\/explore\/[a-z-]+\.svg$/);
    const illustration = readFileSync(new URL(`../../public${f.preview}`, import.meta.url), "utf8");
    assert.doesNotMatch(illustration, /<script|<iframe|\bon\w+\s*=|assets\/screens|(?:src|href)\s*=/i);
  }
});
