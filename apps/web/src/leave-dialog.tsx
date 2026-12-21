import type { Workflow } from './api.js';
import { Modal } from './modal.js';
import { type Library, useAction } from './use-library.js';

type Props = { workflow: Workflow | null; library: Library };

/** Asked before unsaved changes are replaced by another workflow. */
export function LeaveDialog({ workflow, library }: Props) {
  const { busy, error, run } = useAction();
  const { leaving } = library;
  if (!leaving) return null;
  const { go } = leaving;

  function goOn(): void {
    library.stay();
    go();
  }

  return (
    <Modal title={`Save “${workflow?.name}” first?`} onClose={library.stay}>
      <p className="callout">It has changes that are not saved. Without saving they are lost.</p>
      {error && (
        <p className="callout-error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button
          type="button"
          className="button-primary"
          aria-disabled={busy}
          onClick={() =>
            void run(() => library.save()).then((saved) => {
              if (saved) goOn();
            })
          }
        >
          Save
        </button>
        <button type="button" className="button-secondary button-destructive" onClick={goOn}>
          Do not save
        </button>
        <button type="button" className="button-secondary" onClick={library.stay}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
