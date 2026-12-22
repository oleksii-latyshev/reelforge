import { useAtomSet, useAtomValue } from '@effect/atom-react';
import {
  actionAtom,
  draftErrorMessage,
  leavingAtom,
  loadedAtom,
  proceedAtom,
  saveAtom,
  stayAtom,
} from '@/core/workflow-draft';
import { Button } from '@/shared/ui/button';
import { Dialog } from '@/shared/ui/dialog';
import { ErrorText } from '@/shared/ui/error-text';

export function LeaveQuestion() {
  return useAtomValue(leavingAtom) ? <Question /> : null;
}

function Question() {
  const name = useAtomValue(loadedAtom)?.workflow.name;
  const { busy, failure } = useAtomValue(actionAtom('leave'));
  const save = useAtomSet(saveAtom);
  const proceed = useAtomSet(proceedAtom);
  const stay = useAtomSet(stayAtom);
  return (
    <Dialog title={`Save “${name}” first?`} onClose={() => stay(null)}>
      <p className="text-callout m-0">
        It has changes that are not saved. Without saving they are lost.
      </p>
      {failure && <ErrorText role="alert">{draftErrorMessage(failure)}</ErrorText>}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          tone="primary"
          shape="pill"
          size="md"
          aria-disabled={busy}
          onClick={() => save({ place: 'leave', onDone: () => proceed(null) })}
        >
          Save
        </Button>
        <Button tone="danger" shape="pill" onClick={() => proceed(null)}>
          Do not save
        </Button>
        <Button shape="pill" onClick={() => stay(null)}>
          Cancel
        </Button>
      </div>
    </Dialog>
  );
}
