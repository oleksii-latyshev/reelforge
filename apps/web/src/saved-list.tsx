import { type FormEvent, useState } from 'react';
import type { SavedSummary } from './api.js';
import type { Library } from './use-library.js';

type Run = (job: () => Promise<void>, done: string) => Promise<boolean>;
type Props = {
  library: Library;
  /** Another workflow cannot be opened now. */
  locked: boolean;
  busy: boolean;
  run: Run;
  onOpened: () => void;
};

export function SavedList({ library, locked, busy, run, onOpened }: Props) {
  const { list, openId } = library;

  function open(id: string | null): void {
    void run(() => library.open(id), '').then((worked) => worked && onOpened());
  }

  return (
    <section className="modal-section" aria-labelledby="saved-title">
      <h3 id="saved-title" className="subhead">
        Open
      </h3>
      <ul className="saved-list">
        <li className="saved-row">
          <span className="saved-name">
            Explainer reel
            <span className="footnote">{library.builtIn ? 'Built in, open' : 'Built in'}</span>
          </span>
          <button
            type="button"
            className="small-button"
            aria-label="Open Explainer reel"
            disabled={locked || busy}
            onClick={() => open(null)}
          >
            Open
          </button>
        </li>
        {library.templates.map((template) => (
          <li key={template.id} className="saved-row">
            <span className="saved-name">
              {template.workflow.name}
              <span className="footnote">Built in</span>
            </span>
            <button
              type="button"
              className="small-button"
              aria-label={`Open ${template.workflow.name}`}
              disabled={locked || busy}
              onClick={() => {
                library.openTemplate(template);
                onOpened();
              }}
            >
              Open
            </button>
          </li>
        ))}
        {list?.map((saved) => (
          <SavedRow
            key={saved.id}
            saved={saved}
            isOpen={saved.id === openId}
            locked={locked}
            busy={busy}
            library={library}
            run={run}
            onOpen={() => open(saved.id)}
          />
        ))}
      </ul>
      {locked && (
        <p className="footnote">Wait until this video is finished to open another workflow.</p>
      )}
    </section>
  );
}

type RowProps = {
  saved: SavedSummary;
  isOpen: boolean;
  locked: boolean;
  busy: boolean;
  library: Library;
  run: Run;
  onOpen: () => void;
};

function SavedRow({ saved, isOpen, locked, busy, library, run, onOpen }: RowProps) {
  const [mode, setMode] = useState<'row' | 'rename' | 'delete'>('row');
  const { id, name } = saved;

  if (mode === 'rename') {
    return (
      <RenameRow
        name={name}
        busy={busy}
        onCancel={() => setMode('row')}
        onRename={(next) =>
          void run(() => library.rename(id, next), 'Renamed.').then(
            (worked) => worked && setMode('row'),
          )
        }
      />
    );
  }
  if (mode === 'delete') {
    return (
      <li className="saved-row">
        <span className="saved-name">
          Delete “{name}”?
          <span className="footnote">It cannot be undone. The videos it made stay.</span>
        </span>
        <div className="small-buttons">
          <button
            type="button"
            className="small-button button-danger"
            disabled={busy}
            onClick={() => void run(() => library.remove(id), `“${name}” deleted.`)}
          >
            Delete
          </button>
          {/* biome-ignore lint/a11y/noAutofocus: the button that asked is gone; the safe answer takes the focus. */}
          <button type="button" className="small-button" autoFocus onClick={() => setMode('row')}>
            Keep
          </button>
        </div>
      </li>
    );
  }
  const changed = new Date(saved.updated_at).toLocaleString('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return (
    <li className="saved-row">
      <span className="saved-name">
        {name}
        <span className="footnote">{isOpen ? `Open, saved ${changed}` : `Saved ${changed}`}</span>
      </span>
      <div className="small-buttons">
        <RowButton text="Open" name={name} disabled={locked || busy} onClick={onOpen} />
        <RowButton text="Rename" name={name} disabled={busy} onClick={() => setMode('rename')} />
        <RowButton
          text="Duplicate"
          name={name}
          disabled={busy}
          onClick={() => void run(() => library.duplicate(id), 'Duplicated.')}
        />
        <RowButton text="Delete" name={name} disabled={busy} onClick={() => setMode('delete')} />
      </div>
    </li>
  );
}

type ButtonProps = { text: string; name: string; disabled: boolean; onClick: () => void };

function RowButton({ text, name, disabled, onClick }: ButtonProps) {
  return (
    <button
      type="button"
      className="small-button"
      aria-label={`${text} ${name}`}
      disabled={disabled}
      onClick={onClick}
    >
      {text}
    </button>
  );
}

type RenameProps = {
  name: string;
  busy: boolean;
  onCancel: () => void;
  onRename: (name: string) => void;
};

function RenameRow({ name, busy, onCancel, onRename }: RenameProps) {
  const [next, setNext] = useState(name);

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (next.trim()) onRename(next.trim());
  }

  return (
    <li className="saved-row">
      <form className="modal-name" onSubmit={submit}>
        <input
          className="field"
          aria-label={`New name for ${name}`}
          maxLength={100}
          required
          // biome-ignore lint/a11y/noAutofocus: the user asked to type here.
          autoFocus
          value={next}
          onChange={(event) => setNext(event.target.value)}
        />
        <button type="submit" className="small-button" disabled={busy}>
          Rename
        </button>
        <button type="button" className="small-button" onClick={onCancel}>
          Cancel
        </button>
      </form>
    </li>
  );
}
