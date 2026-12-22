import { useAtomSet, useAtomValue } from '@effect/atom-react';
import { type ReactNode, useState } from 'react';
import {
  actionAtom,
  dirtyAtom,
  draftErrorMessage,
  keptAsBuiltInAtom,
  loadedAtom,
  saveAtom,
  savedAtom,
} from '@/core/workflow-draft';
import { Button } from '@/shared/ui/button';
import { ErrorText } from '@/shared/ui/error-text';
import { openDialogAtom } from '../../model/atoms';
import { WorkflowsDialog } from '../workflows-dialog';

type Props = { locked: boolean; sharing: (close: () => void) => ReactNode };

function keptAs(isBuiltIn: boolean, isDirty: boolean): string {
  if (isBuiltIn) return 'Built in';
  return isDirty ? 'Not saved' : 'Saved';
}

export function WorkflowNameLine({ locked, sharing }: Props) {
  const [isListed, setListed] = useState(false);
  const workflow = useAtomValue(loadedAtom)?.workflow;
  const isDirty = useAtomValue(dirtyAtom);
  const isBuiltIn = useAtomValue(keptAsBuiltInAtom);
  const isSaved = useAtomValue(savedAtom) !== null;
  const { busy, failure } = useAtomValue(actionAtom('name'));
  const save = useAtomSet(saveAtom);
  const openDialog = useAtomSet(openDialogAtom);

  function list(): void {
    openDialog(null);
    setListed(true);
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h2 id="workflow-title" className="text-title m-0 min-w-0 font-semibold wrap-anywhere">
          {workflow?.name ?? 'Workflow'}
        </h2>
        {workflow && (
          <span className="text-footnote text-secondary m-0" role="status">
            {keptAs(isBuiltIn, isDirty)}
          </span>
        )}
        {workflow && isDirty && (
          <Button disabled={busy} onClick={() => (isSaved ? save({ place: 'name' }) : list())}>
            Save
          </Button>
        )}
        {workflow && <Button onClick={list}>Workflows</Button>}
      </div>
      {failure && <ErrorText role="alert">{draftErrorMessage(failure)}</ErrorText>}
      {workflow && isListed && (
        <WorkflowsDialog
          name={workflow.name}
          locked={locked}
          sharing={sharing}
          onClose={() => setListed(false)}
        />
      )}
    </>
  );
}
