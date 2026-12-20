import { type ReactNode, useEffect, useRef } from 'react';
import './modal.css';

type Props = { title: string; onClose: () => void; children: ReactNode };

/** A dialog over the page. The focus starts at `data-first`, if something has it; Escape and × close it, and the focus goes back to what opened it. */
export function Modal({ title, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    const element = dialog.current;
    element?.showModal();
    element?.querySelector<HTMLElement>('[data-first]')?.focus();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="modal"
      aria-labelledby="modal-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="step-panel-head">
        <h2 id="modal-title" className="title">
          {title}
        </h2>
        <button type="button" className="step-panel-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}
