import { SavedRows } from '@/features/saved-workflows';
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
  const { openId } = library;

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
        <SavedRows
          openId={openId}
          locked={locked}
          busy={busy}
          run={run}
          onOpen={open}
          onRenamed={library.renamed}
          onRemoved={library.removed}
        />
      </ul>
      {locked && (
        <p className="footnote">Wait until this video is finished to open another workflow.</p>
      )}
    </section>
  );
}
