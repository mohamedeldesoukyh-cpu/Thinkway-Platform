import assert from "node:assert/strict";
import { test } from "node:test";
import { recoverQuotationClipboardLinks, insertQuotationClipboardLinks } from "./quotation-link-paste";

test("recovers spreadsheet hyperlink targets when plain text contains labels", () => {
  assert.equal(recoverQuotationClipboardLinks("Jane\tSam", ["https://instagram.com/jane/?igsh=copy", "https://www.tiktok.com/@sam"], ""), "https://www.instagram.com/jane\nhttps://www.tiktok.com/@sam");
});
test("leaves desktop URL and tab-separated pastes unchanged", () => {
  assert.equal(recoverQuotationClipboardLinks("https://instagram.com/jane/\thttps://www.tiktok.com/@sam", ["https://instagram.com/jane/"], ""), null);
});
test("recovers URI-list links, ignores comments, unsafe and non-profile links", () => {
  const actual = recoverQuotationClipboardLinks("Jane", ["javascript:alert(1)", "https://instagram.com/p/ABC/"], "# clipboard\r\nhttps://instagram.com/jane/");
  assert.equal(actual, "https://www.instagram.com/jane");
});
test("combines plain URLs and hidden targets without duplicates", () => {
  const actual = recoverQuotationClipboardLinks("https://instagram.com/jane/ Sam", ["https://instagram.com/jane/", "https://instagram.com/sam/", "https://instagram.com/sam/"], "");
  assert.equal(actual?.split("\n").length, 2);
});
test("does not invent URLs from labels-only clipboard", () => {
  assert.equal(recoverQuotationClipboardLinks("Jane", [], ""), null);
});
test("replaces selected text and separates adjacent links", () => {
  assert.deepEqual(insertQuotationClipboardLinks("beforeSELECTafter", 6, 12, "URL"), { value: "before\nURL\nafter", caret: 11 });
});

