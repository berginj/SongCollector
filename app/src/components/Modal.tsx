import { useEffect, useId, useRef, type ReactNode } from 'react';

export function Modal({ title, children, busy, wide, onClose }: {
  title: string; children: ReactNode; busy?: boolean; wide?: boolean; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  return <dialog className={`modal${wide ? ' import-modal' : ''}`} ref={dialog} aria-labelledby={titleId}
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="modal-header">
      <h2 id={titleId}>{title}</h2>
      <button type="button" className="modal-close" aria-label="Close" disabled={busy} onClick={onClose}>×</button>
    </header>
    {children}
  </dialog>;
}
