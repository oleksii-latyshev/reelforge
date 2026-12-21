import { useState } from 'react';
import type { Workflow } from './api.js';
import { type Library, useAction } from './use-library.js';
import { WorkflowsDialog } from './workflows-dialog.js';

type Props = { workflow: Workflow | null; library: Library; locked: boolean };

/** The workflow's name, whether it is saved, and the way to the other ones. */
export function WorkflowName({ workflow, library, locked }: Props) {
  const [listed, setListed] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <>
      <div className="workflow-name">
        <h2 id="workflow-title" className="title">
          {workflow?.name ?? 'Workflow'}
        </h2>
        {workflow && (
          <span className="footnote" role="status">
            {keptAs(library)}
          </span>
        )}
        {workflow && library.dirty && (
          <button
            type="button"
            className="small-button"
            disabled={busy}
            onClick={() => (library.openId ? void run(() => library.save()) : setListed(true))}
          >
            Save
          </button>
        )}
        {workflow && (
          <button type="button" className="small-button" onClick={() => setListed(true)}>
            Workflows
          </button>
        )}
      </div>
      {error && (
        <p className="callout-error" role="alert">
          {error}
        </p>
      )}
      {workflow && listed && (
        <WorkflowsDialog
          workflow={workflow}
          library={library}
          locked={locked}
          onClose={() => setListed(false)}
        />
      )}
    </>
  );
}

function keptAs({ builtIn, dirty }: Library): string {
  if (builtIn) return 'Built in';
  return dirty ? 'Not saved' : 'Saved';
}
