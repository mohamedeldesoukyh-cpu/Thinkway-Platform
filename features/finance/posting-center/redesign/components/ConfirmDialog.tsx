import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Warn } from './icons';

/** Native top layer escapes shell containment, makes the background inert,
 * traps keyboard focus and restores focus when the confirmation closes. */
export function ConfirmDialog({ open, label, title, message, detail, confirmLabel,
  cancelLabel = 'Cancel', tone = 'default', busy, onConfirm, onCancel }: {
  open: boolean; label: string; title: string; message: string; detail?: ReactNode;
  confirmLabel: string; cancelLabel?: string; tone?: 'default' | 'destructive';
  busy?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const messageId = useId();
  useEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    const opener = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = 'hidden';
    cancel.current?.focus();
    return () => {
      element.close();
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);
  return <dialog ref={dialog} className="pa-modal__native" role="alertdialog"
    aria-label={label} aria-describedby={messageId}
    onCancel={e => { e.preventDefault(); if (!busy) onCancel(); }}>
    <div className="pa-modal__p">
      <div className="pa-modal__h">
        {tone === 'destructive' && <span className="pa-modal__i"><Warn size={16}/></span>}
        <h2>{title}</h2>
      </div>
      <p id={messageId} className="pa-modal__m">{message}</p>
      {detail}
      <div className="pa-modal__f">
        <button ref={cancel} type="button" className="pa-btn" disabled={busy} onClick={onCancel}>{cancelLabel}</button>
        <button type="button" disabled={busy}
          className={'pa-btn ' + (tone === 'destructive' ? 'pa-btn--danger' : 'pa-btn--pri')}
          onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </div>
  </dialog>;
}
