import { useAtomSet, useAtomValue } from '@effect/atom-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import {
  actionAtom,
  dirtyAtom,
  draftErrorMessage,
  saveAtom,
  savedAtom,
} from '@/core/workflow-draft';
import { Button } from '@/shared/ui/button';
import { Dialog } from '@/shared/ui/dialog';
import { ErrorText } from '@/shared/ui/error-text';
import { TextInput } from '@/shared/ui/text-input';
import { OpenList } from '../open-list';

type Props = {
  name: string;
  locked: boolean;
  sharing: (close: () => void) => ReactNode;
  onClose: () => void;
};

export function WorkflowsDialog({ name, locked, sharing, onClose }: Props) {
  const [next, setNext] = useState(name);
  const isSaved = useAtomValue(savedAtom) !== null;
  const isDirty = useAtomValue(dirtyAtom);
  const { busy, failure, said } = useAtomValue(actionAtom('dialog'));
  const save = useAtomSet(saveAtom);

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (next.trim()) save({ place: 'dialog', name: next.trim(), done: 'Saved.' });
  }

  return (
    <Dialog title="Workflows" onClose={onClose}>
      <form className="grid gap-2" onSubmit={submit}>
        <label className="text-footnote font-semibold" htmlFor="workflow-name">
          {isSaved ? 'Save as a new workflow' : 'Save the one on the canvas'}
        </label>
        <div className="flex flex-wrap gap-2">
          <TextInput
            id="workflow-name"
            data-first={!isSaved && isDirty ? true : undefined}
            maxLength={100}
            required
            value={next}
            onChange={(event) => setNext(event.target.value)}
          />
          <Button type="submit" disabled={busy}>
            Save
          </Button>
        </div>
        <p className="text-footnote text-secondary m-0">
          A name that is taken gets a number. The topic is not saved: every video has its own.
        </p>
      </form>
      <OpenList locked={locked} onOpened={onClose} />
      {sharing(onClose)}
      {failure && <ErrorText role="alert">{draftErrorMessage(failure)}</ErrorText>}
      <p className="text-footnote text-secondary m-0" role="status">
        {said}
      </p>
    </Dialog>
  );
}
