import assert from "node:assert/strict";
import { test } from "node:test";
import { DescriptionHistory } from "./description-history";

const selection = (value: string, start = value.length, end = start) => ({ value, start, end });

test("continuous typing undoes one word and supports redo", () => {
  const history = new DescriptionHistory();
  let text = "";
  for (const char of "Full documentary covering") {
    history.record(selection(text), selection(text + char), "insertText", 100);
    text += char;
  }
  const undone = history.step(selection(text))!;
  assert.equal(undone.value, "Full documentary ");
  assert.equal(history.step(undone, true)?.value, text);
});

test("multiline paste and selection replacement preserve preceding text on undo", () => {
  const history = new DescriptionHistory();
  const original = "- Farm\n- Factory";
  const before = selection(original, 2, 6);
  const after = selection("- Full documentary\n- Factory", 18);
  history.record(before, after, "insertFromPaste");
  assert.deepEqual(history.step(after), before);
});

test("newlines are separate steps and a new edit clears redo", () => {
  const history = new DescriptionHistory();
  history.record(selection("Farm"), selection("Farm\n"), "insertLineBreak");
  assert.equal(history.step(selection("Farm\n"))?.value, "Farm");
  history.record(selection("Farm"), selection("Farms"), "insertText");
  assert.equal(history.step(selection("Farms"), true), undefined);
});
