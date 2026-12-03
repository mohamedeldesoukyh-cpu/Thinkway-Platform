export type TextSelection = { value: string; start: number; end: number; markup?: string };

/** Local text history: continuous typing is grouped by word, never by the whole field. */
export class DescriptionHistory {
  private past: TextSelection[] = [];
  private future: TextSelection[] = [];
  private last: TextSelection | null = null;
  private lastTime = 0;

  record(before: TextSelection, after: TextSelection, inputType: string, now = Date.now()) {
    if (before.value === after.value && before.markup === after.markup) return;
    const inserted = after.value.slice(before.start, after.start);
    const typing = inputType === "insertText" && before.start === before.end && inserted.length === 1;
    const continuesWord = typing && this.last?.value === before.value && this.last.start === before.start
      && this.last.end === before.end && now - this.lastTime < 1000
      && !/\s/.test(before.value[before.start - 1] ?? "") && inserted !== "\n";
    if (!continuesWord) {
      this.past.push(before);
      if (this.past.length > 200) this.past.shift();
    }
    this.future = [];
    this.last = typing ? after : null;
    this.lastTime = now;
  }

  step(current: TextSelection, redo = false): TextSelection | undefined {
    const source = redo ? this.future : this.past;
    const target = source.pop();
    if (!target) return;
    (redo ? this.past : this.future).push(current);
    this.last = null;
    return target;
  }
}
