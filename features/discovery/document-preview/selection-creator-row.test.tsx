import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SelectionCreatorRow } from "./selection-creator-row";
import { summarizeQuotationSelection } from "./document-selection-summary";
import type { QuotationItemRow } from "@/features/quotations/types";

const creator = { creatorKey: "a", name: "Alpha", handle: "alpha", itemIds: ["a1", "a2"], lineOptions: [
  { key: "a1", label: "Deliverables", description: "Reel", itemIds: ["a1"] },
  { key: "a2", label: "Additional Service", description: "Boosting", itemIds: ["a2"] },
] };
const items = [
  { id: "a1", unified_id: "a", revenue_egp: 1000, cost_egp: 500 },
  { id: "a2", unified_id: "a", revenue_egp: 2500, cost_egp: 1500 },
] as QuotationItemRow[];
const summarize = (ids: string[]) => summarizeQuotationSelection(items, ids);
function render(selectedIds: string[], hideMoney = false) {
  return renderToStaticMarkup(<SelectionCreatorRow creator={creator} selected={new Set(selectedIds)} platforms={new Set()}
    summary={summarize(selectedIds.length ? selectedIds : creator.itemIds)} summarize={summarize}
    hideMoney={hideMoney} readOnlyOptions={false} onToggle={() => {}} onToggleItems={() => {}} />);
}

test("empty proposal shows available prices without selecting or adding them to totals", () => {
  const html = render([]);
  assert.match(html, /EGP 3,500/);
  assert.match(html, /EGP 2,000/);
  assert.match(html, /EGP 1,500/);
  assert.doesNotMatch(html, /checked=""/);
  assert.equal(summarize([]).metrics.find(metric => metric.label === "Client cost")?.value, "EGP 0");
});

test("partial selection shows selected prices and clearing restores available prices", () => {
  assert.match(render(["a2"]), /EGP 2,500/);
  assert.doesNotMatch(render(["a2"]), /EGP 3,500/);
  assert.match(render([]), /EGP 3,500/);
});

test("money remains hidden in price-free modes", () => {
  assert.doesNotMatch(render([], true), /EGP/);
});
