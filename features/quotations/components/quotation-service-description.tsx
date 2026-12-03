"use client";

import { useEffect, useRef, useState } from "react";
import { DescriptionHistory, type TextSelection } from "../description-history";

/** Multiline scope with local word-level undo while editing. */
export function QuotationServiceDescription({ value, derived, readOnly, onChange }: {
  value: string; derived: string; readOnly: boolean; onChange: (value: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const history = useRef(new DescriptionHistory());
  const beforeInput = useRef<TextSelection>({ value: "", start: 0, end: 0 });
  const editor = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const field = editor.current;
    if (!field) return;
    const capture = () => { beforeInput.current = { value: field.value, start: field.selectionStart, end: field.selectionEnd }; };
    field.addEventListener("beforeinput", capture);
    return () => field.removeEventListener("beforeinput", capture);
  }, [editing]);
  function commit() {
    setEditing(false);
    if (draft.trim() !== value) onChange(draft.trim());
  }
  if (editing) return <textarea ref={editor} autoFocus className="in in--xs qx-svc__descin" aria-label="Service description" value={draft} placeholder={derived || "Describe this package"}
    rows={Math.min(12, Math.max(4, draft.split("\n").length))}
    title="Enter or Shift+Enter for a new line. Ctrl+Enter to finish. Ctrl+Z to undo typing."
    onChange={event => {
      const field = event.currentTarget;
      history.current.record(beforeInput.current, { value: field.value, start: field.selectionStart, end: field.selectionEnd }, (event.nativeEvent as InputEvent).inputType);
      setDraft(field.value);
    }} onBlur={commit}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === "z" || key === "y")) {
        event.preventDefault();
        event.stopPropagation();
        const field = event.currentTarget;
        const target = history.current.step({ value: field.value, start: field.selectionStart, end: field.selectionEnd }, key === "y" || event.shiftKey);
        if (target) {
          setDraft(target.value);
          requestAnimationFrame(() => field.setSelectionRange(target.start, target.end));
        }
      }
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); commit(); }
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setEditing(false); }
    }} />;
  return <button type="button" className={`qx-svc__desc ${!value || value === derived ? "qx-svc__desc--derived" : ""}`} disabled={readOnly}
    title="Click to edit the service description" onClick={() => { history.current = new DescriptionHistory(); setDraft(value); setEditing(true); }}>
    {value || derived || "Add a description"}
  </button>;
}
