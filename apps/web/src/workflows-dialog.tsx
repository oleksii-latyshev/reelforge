import { type FormEvent, useEffect, useRef, useState } from 'react';
import { ApiError, type Workflow } from './api.js';
import { Modal } from './modal.js';
import { SavedList } from './saved-list.js';
import { fileName, toFile } from './share.js';
import { type Library, useAction } from './use-library.js';

type Props = {
  workflow: Workflow;
  library: Library;
  /** While a job runs its workflow stays on screen. */
  locked: boolean;
  onClose: () => void;
};

/** Everything about keeping a workflow: save it, open another one, pass it on as a file. */
export function WorkflowsDialog({ workflow, library, locked, onClose }: Props) {
  const action = useAction();
  const [name, setName] = useState(workflow.name);
  const [said, setSaid] = useState('');

  // biome-ignore lint/correctness/useExhaustiveDependencies: the list is read once, on opening.
  useEffect(() => void action.run(library.refresh), []);

  async function run(job: () => Promise<void>, done: string): Promise<boolean> {
    setSaid('');
    const worked = await action.run(job);
    if (worked) setSaid(done);
    return worked;
  }

  function save(event: FormEvent): void {
    event.preventDefault();
    if (name.trim()) void run(() => library.save(name.trim()), 'Saved.');
  }

  return (
    <Modal title="Workflows" onClose={onClose}>
      <form className="modal-section" onSubmit={save}>
        <label className="subhead" htmlFor="workflow-name">
          {library.openId ? 'Save as a new workflow' : 'Save the one on the canvas'}
        </label>
        <div className="modal-name">
          <input
            id="workflow-name"
            data-first={library.openId === null && library.dirty ? true : undefined}
            className="field"
            maxLength={100}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <button type="submit" className="small-button" disabled={action.busy}>
            Save
          </button>
        </div>
        <p className="footnote">
          A name that is taken gets a number. The topic is not saved: every video has its own.
        </p>
      </form>
      <SavedList
        library={library}
        locked={locked}
        busy={action.busy}
        run={run}
        onOpened={onClose}
      />
      <Share
        workflow={workflow}
        locked={locked || action.busy}
        run={run}
        onImport={(file) =>
          void run(() => library.importFile(file), '').then((worked) => worked && onClose())
        }
      />
      {action.error && (
        <p className="callout-error" role="alert">
          {action.error}
        </p>
      )}
      <p className="footnote" role="status">
        {said}
      </p>
    </Modal>
  );
}

type ShareProps = {
  workflow: Workflow;
  locked: boolean;
  run: (job: () => Promise<void>, done: string) => Promise<boolean>;
  onImport: (file: File) => void;
};

function Share({ workflow, locked, run, onImport }: ShareProps) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <section className="modal-section" aria-labelledby="share-title">
      <h3 id="share-title" className="subhead">
        Share
      </h3>
      <div className="small-buttons">
        <button
          type="button"
          className="small-button"
          onClick={() => void run(() => download(workflow), 'Exported to your downloads.')}
        >
          Export a file
        </button>
        <button
          type="button"
          className="small-button"
          onClick={() => void run(() => copy(workflow), 'Copied as JSON.')}
        >
          Copy as JSON
        </button>
        <button
          type="button"
          className="small-button"
          disabled={locked}
          onClick={() => picker.current?.click()}
        >
          Import a file
        </button>
        <input
          ref={picker}
          type="file"
          hidden
          accept=".json,application/json"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) onImport(file);
          }}
        />
      </div>
      <p className="footnote">
        The file has the steps, their models, your instructions, the style and the notes. The topic,
        keys and videos stay here.
      </p>
    </section>
  );
}

async function download(workflow: Workflow): Promise<void> {
  const url = URL.createObjectURL(new Blob([toFile(workflow)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName(workflow);
  link.click();
  // The browser reads the URL after the click.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function copy(workflow: Workflow): Promise<void> {
  try {
    await navigator.clipboard.writeText(toFile(workflow));
  } catch {
    throw new ApiError('The browser did not allow copying. Export a file instead.');
  }
}
