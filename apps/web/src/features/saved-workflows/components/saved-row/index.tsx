import { useAtomSet, useAtomValue } from '@effect/atom-react';
import { useState } from 'react';
import type { SavedWorkflowSummary } from '@/core/api';
import { actionAtom } from '@/core/workflow-draft';
import { Button } from '@/shared/ui/button';
import { duplicateSavedAtom, removeSavedAtom, renameSavedAtom } from '../../model/atoms';
import { RenameRow } from '../rename-row';
import { row } from '../saved-rows/styles';

type Props = {
  saved: SavedWorkflowSummary;
  isOpen: boolean;
  locked: boolean;
  onOpen: (savedId: string) => void;
};

export function SavedRow({ saved, isOpen, locked, onOpen }: Props) {
  const [mode, setMode] = useState<'row' | 'rename' | 'delete'>('row');
  const { busy } = useAtomValue(actionAtom('dialog'));
  const rename = useAtomSet(renameSavedAtom);
  const duplicate = useAtomSet(duplicateSavedAtom);
  const remove = useAtomSet(removeSavedAtom);
  const { id, name } = saved;
  const styles = row();

  if (mode === 'rename') {
    return (
      <RenameRow
        name={name}
        busy={busy}
        onCancel={() => setMode('row')}
        onRename={(next) => rename({ savedId: id, name: next, onDone: () => setMode('row') })}
      />
    );
  }
  if (mode === 'delete') {
    return (
      <li className={styles.item()}>
        <span className={styles.name()}>
          Delete “{name}”?
          <span className={styles.note()}>It cannot be undone. The videos it made stay.</span>
        </span>
        <div className={styles.buttons()}>
          <Button tone="danger" disabled={busy} onClick={() => remove({ savedId: id, name })}>
            Delete
          </Button>
          <Button autoFocus onClick={() => setMode('row')}>
            Keep
          </Button>
        </div>
      </li>
    );
  }
  const changed = new Date(saved.updated_at).toLocaleString('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return (
    <li className={styles.item()}>
      <span className={styles.name()}>
        {name}
        <span className={styles.note()}>
          {isOpen ? `Open, saved ${changed}` : `Saved ${changed}`}
        </span>
      </span>
      <div className={styles.buttons()}>
        <Button aria-label={`Open ${name}`} disabled={locked || busy} onClick={() => onOpen(id)}>
          Open
        </Button>
        <Button aria-label={`Rename ${name}`} disabled={busy} onClick={() => setMode('rename')}>
          Rename
        </Button>
        <Button aria-label={`Duplicate ${name}`} disabled={busy} onClick={() => duplicate(id)}>
          Duplicate
        </Button>
        <Button aria-label={`Delete ${name}`} disabled={busy} onClick={() => setMode('delete')}>
          Delete
        </Button>
      </div>
    </li>
  );
}
