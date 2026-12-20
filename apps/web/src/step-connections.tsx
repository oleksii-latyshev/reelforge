import type { NodeType, Workflow } from './api.js';
import { inputsOf, makers } from './graph-edits.js';
import { stepName } from './workflow-graph.js';

type Props = {
  workflow: Workflow;
  types: NodeType[];
  id: string;
  locked: boolean;
  onConnect: (to: string, from: string | null) => void;
};

/** Where the step gets each input from: the way to connect steps without dragging. */
export function StepConnections({ workflow, types, id, locked, onConnect }: Props) {
  const inputs = inputsOf(workflow, types, id);
  if (inputs.length === 0) return null;
  return (
    <fieldset className="inputs">
      <legend className="subhead">Gets</legend>
      {inputs.map(({ ref, kind, from, choices }) => (
        <div key={ref} className="input">
          <label htmlFor={`input-${ref}`}>{kind}</label>
          <select
            id={`input-${ref}`}
            value={from ?? ''}
            disabled={locked || (choices.length === 0 && from === null)}
            aria-invalid={from === null}
            aria-describedby={from === null ? `needs-${ref}` : undefined}
            onChange={(event) => onConnect(ref, event.target.value || null)}
          >
            <option value="">Not connected</option>
            {choices.map((choice) => {
              const node = workflow.nodes.find((candidate) => candidate.id === choice.step);
              return (
                <option key={choice.from} value={choice.from}>
                  {node ? stepName(node, types) : choice.step}
                </option>
              );
            })}
          </select>
          {from === null && (
            <p id={`needs-${ref}`} className="input-needs">
              {choices.length > 0
                ? 'Choose a step to get it from.'
                : `Add a step that makes it: ${makers(types, kind)}.`}
            </p>
          )}
        </div>
      ))}
    </fieldset>
  );
}
