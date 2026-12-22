import { type ReactNode, useEffect, useId, useRef } from 'react';
import { CloseButton } from '@/shared/ui/close-button';

type Props = { title: string; onClose: () => void; children: ReactNode };

export function Dialog({ title, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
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
      className="dialog-box rounded-card bg-surface text-label shadow-dialog box-border content-start gap-5 overflow-y-auto border-0 p-6 backdrop:bg-black/32 open:grid"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="flex items-center justify-between">
        <h2 id={titleId} className="text-title m-0 font-semibold wrap-anywhere">
          {title}
        </h2>
        <CloseButton label="Close" onClick={onClose} />
      </div>
      {children}
    </dialog>
  );
}
