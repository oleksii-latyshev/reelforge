import { useAtomSet } from '@effect/atom-react';
import { useState } from 'react';
import type { SavedWorkflowSummary } from '@/core/api';
import { Button } from '@/shared/ui/button';
import { duplicateSavedAtom, removeSavedAtom, renameSavedAtom } from '../../model/atoms';
import type { RowActions } from '../../types';
import { RenameRow } from '../rename-row';

type Props = RowActions & { saved: SavedWorkflowSummary; isOpen: boolean };

const ROW =
  'box-border flex min-h-14 flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-callout not-last:border-b not-last:border-separator';
const NAME = 'min-w-0 flex-1 basis-40 wrap-anywhere';
const NOTE = 'block text-footnote text-secondary';
const BUTTONS = 'flex flex-wrap gap-1';

export function SavedRow({
  saved,
  isOpen,
  locked,
  busy,
  run,
  onOpen,
  onRenamed,
  onRemoved,
}: Props) {
  const [mode, setMode] = useState<'row' | 'rename' | 'delete'>('row');
  const rename = useAtomSet(renameSavedAtom, { mode: 'promise' });
  const duplicate = useAtomSet(duplicateSavedAtom, { mode: 'promise' });
  const remove = useAtomSet(removeSavedAtom, { mode: 'promise' });
  const { id, name } = saved;

  function renameTo(next: string): Promise<void> {
    return rename({ savedId: id, name: next }).then(onRenamed);
  }

  if (mode === 'rename') {
    return (
      <RenameRow
        name={name}
        busy={busy}
        onCancel={() => setMode('row')}
        onRename={(next) =>
          void run(() => renameTo(next), 'Renamed.').then((worked) => worked && setMode('row'))
        }
      />
    );
  }
  if (mode === 'delete') {
    return (
      <li className={ROW}>
        <span className={NAME}>
          Delete “{name}”?
          <span className={NOTE}>It cannot be undone. The videos it made stay.</span>
        </span>
        <div className={BUTTONS}>
          <Button
            tone="danger"
            disabled={busy}
            onClick={() =>
              void run(() => remove(id).then(() => onRemoved(id)), `“${name}” deleted.`)
            }
          >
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
    <li className={ROW}>
      <span className={NAME}>
        {name}
        <span className={NOTE}>{isOpen ? `Open, saved ${changed}` : `Saved ${changed}`}</span>
      </span>
      <div className={BUTTONS}>
        <Button aria-label={`Open ${name}`} disabled={locked || busy} onClick={() => onOpen(id)}>
          Open
        </Button>
        <Button aria-label={`Rename ${name}`} disabled={busy} onClick={() => setMode('rename')}>
          Rename
        </Button>
        <Button
          aria-label={`Duplicate ${name}`}
          disabled={busy}
          onClick={() => void run(() => duplicate(id).then(() => undefined), 'Duplicated.')}
        >
          Duplicate
        </Button>
        <Button aria-label={`Delete ${name}`} disabled={busy} onClick={() => setMode('delete')}>
          Delete
        </Button>
      </div>
    </li>
  );
}
