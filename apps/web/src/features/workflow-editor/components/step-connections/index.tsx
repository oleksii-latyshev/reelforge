import { inputsOf, makers, type NodeType, stepName, type Workflow } from '@/core/workflow-draft';
import { Select } from '@/shared/ui/select';

type Props = {
  workflow: Workflow;
  types: readonly NodeType[];
  id: string;
  isLocked: boolean;
  onConnect: (to: string, from: string | null) => void;
};

export function StepConnections({ workflow, types, id, isLocked, onConnect }: Props) {
  const inputs = inputsOf(workflow, types, id);
  if (inputs.length === 0) return null;
  return (
    <fieldset className="text-footnote m-0 grid min-w-0 gap-2 border-0 p-0">
      <legend className="text-footnote p-0 pb-2 font-semibold">Gets</legend>
      {inputs.map(({ ref, kind, from, choices }) => (
        <div key={ref} className="grid-input grid items-center gap-x-2 gap-y-1">
          <label htmlFor={`input-${ref}`}>{kind}</label>
          <Select
            size="sm"
            id={`input-${ref}`}
            value={from ?? ''}
            disabled={isLocked || (choices.length === 0 && from === null)}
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
          </Select>
          {from === null && (
            <p id={`needs-${ref}`} className="text-caption text-destructive col-start-2 m-0">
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
