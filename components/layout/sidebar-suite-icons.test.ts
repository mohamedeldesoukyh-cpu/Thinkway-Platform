import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NAV_SECTIONS } from "./app-navigation";
import { SidebarSuiteIcon, type SidebarIconKey } from "./sidebar-suite-icons";

test("all navigation and Explore glyphs exist in the safe same-origin sprite", () => {
  const sprite = readFileSync(new URL("../../public/workspace-icons.svg", import.meta.url), "utf8");
  const names = new Set([...sprite.matchAll(/<symbol id="([^"]+)"/g)].map(m => m[1]));
  for (const item of NAV_SECTIONS.flatMap(section => section.items)) assert.ok(names.has(item.icon), item.icon);
  for (const name of ["left", "right", "check", "compass", "lock", "close", "zoom"]) assert.ok(names.has(`explore-${name}`));
  assert.doesNotMatch(sprite, /<script|<foreignObject|<iframe|\bon\w+=|(?:src|href)=/i);
  assert.equal(names.size, 51);
});
test("icon rendering preserves size, stroke, accessibility and unknown-icon fallback", () => {
  const icon = renderToStaticMarkup(createElement(SidebarSuiteIcon, { name: "home", className: "ic" }));
  assert.match(icon, /width="18"/);
  assert.match(icon, /stroke="currentColor"/);
  assert.match(icon, /aria-hidden="true"/);
  assert.match(icon, /href="\/workspace-icons.svg#home"/);
  const fallback = renderToStaticMarkup(createElement(SidebarSuiteIcon, { name: "unknown" as SidebarIconKey }));
  assert.match(fallback, /href="\/workspace-icons.svg#doc"/);
});
