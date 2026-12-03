"use client";

import { useQuotationListLayout } from "../use-quotation-list-layout";
import { useEffect, useRef, useState } from "react";
import { DESCRIPTION_FONTS, descriptionFromDom, descriptionHtml, descriptionPlainText, type DescriptionFont } from "@/lib/quotations/service-description-format";
import { descriptionList } from '../description-lists';
import { DESCRIPTION_FONT_CSS } from '@/lib/quotations/description-font-styles';
import { DescriptionHistory, type TextSelection } from "../description-history";
import { DESCRIPTION_MAX_CHARACTERS, DESCRIPTION_MAX_LINES, descriptionLimitError, descriptionCardLimitError } from "../description-limits";

function snapshot(field: HTMLElement): TextSelection {
  const markup = descriptionFromDom(field);
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const offset = (node: Node, position: number) => {
    const prefix = document.createRange();
    prefix.selectNodeContents(field);
    prefix.setEnd(node, position);
    return descriptionPlainText(descriptionFromDom(prefix.cloneContents())).length;
  };
  return { value: descriptionPlainText(markup), markup,
    start: range && field.contains(range.startContainer) ? offset(range.startContainer, range.startOffset) : 0,
    end: range && field.contains(range.endContainer) ? offset(range.endContainer, range.endOffset) : 0 };
}

function restore(field: HTMLElement, state: TextSelection) {
  field.innerHTML = descriptionHtml(state.markup ?? state.value);
  const locate = (offset: number): [Node, number] => {
    const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let node: Node | null;
    let remaining = offset;
    while ((node = walker.nextNode())) {
      if (node.nodeType === 3) {
        const length = node.textContent?.length ?? 0;
        if (remaining <= length) return [node, remaining];
        remaining -= length;
      } else if ((node as HTMLElement).tagName === "BR") {
        if (remaining === 0) return [node.parentNode!, Array.from(node.parentNode!.childNodes).indexOf(node as ChildNode)];
        remaining--;
      }
    }
    return [field, field.childNodes.length];
  };
  const range = document.createRange();
  range.setStart(...locate(state.start));
  range.setEnd(...locate(state.end));
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** Multiline scope with inline formatting and local word-level undo. */
export function QuotationServiceDescription({ quotationId, value, derived, readOnly, onChange, registerSaveFlush }: {
  quotationId: string;
  value: string; derived: string; readOnly: boolean; onChange: (value: string) => void;
  registerSaveFlush?: (flush: () => void) => () => void;
}) {
  const [horizontal] = useQuotationListLayout(quotationId);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [limitMessage, setLimitMessage] = useState<string | null>(null);
  const [wrap, setWrap] = useState(true);
  const [font, setFont] = useState<DescriptionFont>('default');
  const [color, setColor] = useState('#080642');
  const [colorOpen, setColorOpen] = useState(false);
  const history = useRef(new DescriptionHistory());
  const beforeInput = useRef<TextSelection>({ value: "", start: 0, end: 0 });
  const editor = useRef<HTMLDivElement>(null);
  const initial = useRef("");
  const runningCommand = useRef(false);
  const toolbarSelection = useRef<Range | null>(null);
  const flushRef = useRef(() => {});
  useEffect(() => { flushRef.current = () => {
    const error = descriptionCardLimitError(editor.current ? descriptionFromDom(editor.current) : value, horizontal);
    if (error) { setLimitMessage(error); throw new Error(error); }
    if (editor.current) commit();
  }; });
  useEffect(() => registerSaveFlush?.(() => flushRef.current()), [registerSaveFlush]);
  useEffect(() => {
    const field = editor.current;
    if (!field) return;
    field.innerHTML = descriptionHtml(initial.current);
    field.focus();
    beforeInput.current = snapshot(field);
    const capture = () => { if (!runningCommand.current) beforeInput.current = snapshot(field); };
    field.addEventListener("beforeinput", capture);
    return () => field.removeEventListener("beforeinput", capture);
  }, [editing]);

  function acceptInput(inputType: string) {
    const field = editor.current!;
    const after = snapshot(field);
    const error = descriptionCardLimitError(after.markup!, horizontal);
    const before = beforeInput.current;
    if (error && (after.value.length >= before.value.length || after.value.split("\n").length > before.value.split("\n").length)) {
      restore(field, before);
      setLimitMessage(error);
      return;
    }
    history.current.record(before, after, inputType);
    setDraft(after.markup!);
    if (!error) onChange(after.markup!.trim());
    setLimitMessage(error);
  }

  function command(name: string, text?: string) {
    const field = editor.current;
    if (!field) return;
    beforeInput.current = snapshot(field);
    runningCommand.current = true;
    try { document.execCommand(name, false, text); } finally { runningCommand.current = false; }
    acceptInput(name);
  }

  function captureSelection() {
    const selection = window.getSelection();
    if (selection?.rangeCount && editor.current?.contains(selection.anchorNode)) toolbarSelection.current = selection.getRangeAt(0).cloneRange();
  }

  function selectCommand(name: string, value: string) {
    editor.current?.focus();
    if (toolbarSelection.current) {
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(toolbarSelection.current);
    }
    command(name, value);
    captureSelection();
  }

  function list(numbered: boolean) {
    const field = editor.current!;
    const before = snapshot(field);
    const after = descriptionList(before, numbered);
    const error = descriptionCardLimitError(after.markup!, horizontal);
    if (error) { setLimitMessage(error); return; }
    history.current.record(before, after, numbered ? 'numberedList' : 'bulletList');
    restore(field, after);
    setDraft(after.markup!);
    onChange(after.markup!.trim());
    setLimitMessage(null);
  }

  function commit() {
    const next = editor.current ? descriptionFromDom(editor.current) : draft;
    const error = descriptionCardLimitError(next, horizontal);
    if (error && next !== value) { setLimitMessage(error); return; }
    setEditing(false);
    if (next.trim() !== value) onChange(next.trim());
  }
  const plain = descriptionPlainText(draft);
  if (editing) return <div onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) commit(); }}>
    <style>{DESCRIPTION_FONT_CSS}</style>
    <div role="toolbar" aria-label="Description formatting" style={{display:'flex',alignItems:'center',gap:3,flexWrap:'wrap',padding:'3px 0',fontSize:11}}>
      {([['bold', 'Bold', 'Ctrl+B', 'B'], ['italic', 'Italic', 'Ctrl+L', 'I'], ['underline', 'Underline', 'Ctrl+U', 'U']] as const).map(([name, label, shortcut, symbol]) =>
        <button key={name} type="button" title={`${label} (${shortcut})`} aria-label={label} className="rounded border" style={{width:25,height:24,fontSize:12,fontWeight:name==='bold'?700:400,fontStyle:name==='italic'?'italic':'normal',textDecoration:name==='underline'?'underline':'none'}} onMouseDown={event => event.preventDefault()} onClick={() => command(name)}>{symbol}</button>)}
      <button type="button" aria-label="Numbered list" title="Numbered list" className="rounded border" style={{width:28,height:24}} onMouseDown={e=>e.preventDefault()} onClick={()=>list(true)}>1.</button>
      <button type="button" aria-label="Bullet list" title="Bullet list" className="rounded border" style={{width:25,height:24}} onMouseDown={e=>e.preventDefault()} onClick={()=>list(false)}>•</button>
      <button type="button" aria-label="Wrap text" aria-pressed={wrap} title="Wrap text in the editor on/off" className="rounded border" style={{height:24,padding:'0 5px',background:wrap?'#eef3ff':undefined}} onMouseDown={e=>e.preventDefault()} onClick={()=>setWrap(!wrap)}>↵</button>
      <select aria-label="Font style" title="Font style" value={font} onMouseDown={captureSelection} onFocus={captureSelection} onChange={e=>{const next=e.target.value as DescriptionFont;setFont(next);selectCommand('fontName',next==='default'?'inherit':DESCRIPTION_FONTS[next]);}} style={{width:90,height:24,fontSize:11,border:'1px solid #dbe2ee',borderRadius:4}}>
        <option value="default">Default font</option><option value="arial">Arimo</option><option value="georgia">Gelasio</option>
      </select>
      <span style={{position:'relative'}}>
        <button type="button" aria-label="Text color" aria-expanded={colorOpen} title="Text color" className="rounded border" onMouseDown={e=>{captureSelection();e.preventDefault();}} onClick={()=>setColorOpen(!colorOpen)} style={{width:26,height:24,borderBottom:`3px solid ${color}`}}>A</button>
        {colorOpen && <span role="group" aria-label="Text colors" style={{position:'absolute',right:0,top:27,zIndex:30,background:'#fff',border:'1px solid #dbe2ee',borderRadius:5,padding:6,boxShadow:'0 3px 12px #0002',width:150,display:'flex',flexWrap:'wrap',gap:5}}>
          {['#080642','#000000','#0057ff','#a3005f','#c62828','#167d40'].map(hex=><button type="button" key={hex} aria-label={`Color ${hex}`} title={hex} onMouseDown={e=>e.preventDefault()} onClick={()=>{setColor(hex);selectCommand('foreColor',hex);setColorOpen(false);}} style={{background:hex,width:18,height:18,border:'1px solid #dbe2ee',borderRadius:3}} />)}
          <input aria-label="Custom text color" value={color} maxLength={7} onChange={e=>setColor(e.target.value)} style={{width:85,height:24,border:'1px solid #dbe2ee',borderRadius:3,fontSize:11,padding:'0 4px'}} />
          <button type="button" disabled={!/^#[0-9a-f]{6}$/i.test(color)} onClick={()=>{selectCommand('foreColor',color);setColorOpen(false);}} style={{fontSize:11}}>Apply</button>
        </span>}
      </span>
    </div>
    <div ref={editor} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Service description"
      aria-invalid={Boolean(descriptionLimitError(draft))} className="in in--xs qx-svc__descin" style={{ minHeight: 100, whiteSpace: wrap ? 'pre-wrap' : 'pre', overflowWrap: wrap ? 'anywhere' : 'normal', overflowX:'auto' }}
      onInput={event => { if (!runningCommand.current) acceptInput((event.nativeEvent as InputEvent).inputType); }}
      onPaste={event => { event.preventDefault(); command('insertText', event.clipboardData.getData('text/plain')); }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        const key = event.key.toLowerCase();
        const mod = (event.ctrlKey || event.metaKey) && !event.altKey;
        if (mod && ['b', 'l', 'i', 'u'].includes(key)) {
          event.preventDefault(); event.stopPropagation();
          command(key === 'b' ? 'bold' : key === 'u' ? 'underline' : 'italic');
        } else if (mod && (key === 'z' || key === 'y')) {
          event.preventDefault(); event.stopPropagation();
          const target = history.current.step(snapshot(event.currentTarget), key === 'y' || event.shiftKey);
          if (target) { restore(event.currentTarget, target); setDraft(target.markup ?? target.value); onChange((target.markup ?? target.value).trim()); setLimitMessage(descriptionLimitError(target.value)); }
        } else if (event.key === 'Enter') {
          event.preventDefault(); event.stopPropagation();
          if (mod) commit();
          else {
            const current = snapshot(event.currentTarget);
            const line = current.value.slice(0, current.start).split('\n').pop() ?? '';
            const numbered = line.match(/^(\d+)\. /);
            const prefix = event.shiftKey ? '' : numbered ? `${Number(numbered[1]) + 1}. ` : line.startsWith('• ') ? '• ' : '';
            if (prefix) command('insertText', `\n${prefix}`); else command('insertLineBreak');
          }
        } else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onChange(initial.current); setEditing(false); }
      }} />
    <p className="text-xs text-muted-foreground" aria-live="polite">{plain.length}/{DESCRIPTION_MAX_CHARACTERS} characters · {plain.split('\n').length}/{DESCRIPTION_MAX_LINES} typed lines · Max 6 wrapped {horizontal ? "horizontal description" : "normal card"} lines · Ctrl+Enter to finish</p>
    {limitMessage && <p className="text-xs text-destructive" role="alert">{limitMessage}</p>}
  </div>;
  return <><style>{DESCRIPTION_FONT_CSS}</style><button type="button" className={`qx-svc__desc ${!value || value === derived ? 'qx-svc__desc--derived' : ''}`} disabled={readOnly}
    title="Click to edit the service description" onClick={() => { history.current = new DescriptionHistory(); initial.current = value; setLimitMessage(descriptionCardLimitError(value, horizontal)); setDraft(value); setEditing(true); }}
    dangerouslySetInnerHTML={{ __html: descriptionHtml(value || derived || 'Add a description') }} /></>;
}
