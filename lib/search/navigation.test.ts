import assert from "node:assert/strict";
import test from "node:test";
import { documentNumberLookupCandidates } from "@/lib/documents/format-document-number";
import { NAV_SECTIONS } from "@/components/layout/app-navigation";
import { API_ROUTE_CLASSIFICATIONS } from "@/lib/security/workspace-classification-registry";
import { CONTROL_CENTER, findNavigation, normalizeSearch, recordSearchTerm, type SearchItem } from "./navigation";

const items: SearchItem[] = [
  { label: "Discovery Control Center", href: CONTROL_CENTER, description: "Administration", icon: "search", category: "Settings", keywords: "Phyllo credit meter API credits analytics usage مركز التحكم" },
  { label: "Bank Reconciliation", href: "/accounting#reconciliation", description: "Accounting", icon: "post", category: "Pages", keywords: "التسوية البنكية مطابقة البنوك" },
  { label: "Add Client", href: "/clients?new=1", description: "New client form", icon: "client", category: "Actions", keywords: "create customer إضافة عميل" },
  { label: "Clients", href: "/clients", description: "Directory", icon: "client", category: "Pages" },
];

test("finds partial, misspelled, bilingual, synonym and action queries", () => {
  for (const [query, expected] of [
    ["phyl", CONTROL_CENTER], ["phlylo", CONTROL_CENTER], ["API credits", CONTROL_CENTER],
    ["analytics usage", CONTROL_CENTER], ["مَرْكَز التحكم", CONTROL_CENTER],
    ["bank reconcilation", "/accounting#reconciliation"], ["التسويه البنكيه", "/accounting#reconciliation"],
    ["اضافة عميل", "/clients?new=1"], ["create customer", "/clients?new=1"],
  ]) assert.equal(findNavigation(items, query)[0]?.href, expected, query);
  assert.equal(findNavigation(items, "clients")[0]?.href, "/clients");
  assert.deepEqual(findNavigation(items, "without a match"), []);
});

test("search only matches the authorized catalog and limits navigation results", () => {
  assert.deepEqual(findNavigation(items.filter(item => item.category !== "Settings"), "Phyllo"), []);
  assert.equal(findNavigation(items, "client", 1).length, 1);
  assert.equal(findNavigation(Array.from({ length: 200 }, (_, index) => ({ ...items[3], href: "/clients/" + index })), "clients").length, 18);
});

test("record normalization removes wildcard characters and resolves displayed references", () => {
  assert.equal(recordSearchTerm(" INV-٢٦-۱%* "), "INV-26-1");
  assert.equal(normalizeSearch("رَقْم ٢٧"), "رقم 27");
  assert.ok(documentNumberLookupCandidates("INV-26-1").includes("INV-2026-0001"));
  assert.ok(documentNumberLookupCandidates("Camp#26-1").includes("TW-2026-0001"));
  assert.equal(recordSearchTerm("a".repeat(100)).length, 80);
});

test("Control Center is immediately below Operations and record search is internal", () => {
  const items = NAV_SECTIONS.find(section => section.group === "Administration")?.items ?? [];
  const operations = items.findIndex(item => item.href === "/operations");
  assert.ok(operations >= 0);
  assert.equal(items[operations + 1]?.href, CONTROL_CENTER);
  assert.equal(API_ROUTE_CLASSIFICATIONS["/api/global-search"], "internal_workspace");
});
