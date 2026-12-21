import type { NodeType, Workflow, WorkflowNode } from './api.js';
import type { LoopResult } from './critique.js';
import { writerOf } from './graph-edits.js';
import { stepName } from './workflow-graph.js';

const MOST_ROUNDS = 10;
export const DEFAULT_ROUNDS = 3;

type Props = {
  workflow: Workflow;
  types: NodeType[];
  node: WorkflowNode;
  locked: boolean;
  /** Sends the notes back for up to this many rounds, or stops it with null. */
  onLoop: (rounds: number | null) => void;
};

/** On a critic: whether its notes go back to the script it reads, and for how many rounds. */
export function LoopSetting({ workflow, types, node, locked, onLoop }: Props) {
  const writer = writerOf(workflow, types, node.id);
  const back = workflow.edges.find(
    (edge) => edge.max_rounds !== null && edge.from === `${node.id}.notes`,
  );
  const rounds = back?.max_rounds ?? null;
  const writerNode = workflow.nodes.find((candidate) => candidate.id === writer);
  const name = writerNode ? stepName(writerNode, types) : 'the script';
  return (
    <div className="step-panel-field">
      <label className="loop-switch">
        <input
          type="checkbox"
          checked={rounds !== null}
          disabled={locked || writer === null}
          aria-describedby="setting-loop-hint"
          onChange={(event) => onLoop(event.target.checked ? DEFAULT_ROUNDS : null)}
        />
        <span className="subhead">Send the notes back to {name}</span>
      </label>
      {rounds !== null && (
        <>
          <label className="subhead" htmlFor="setting-rounds">
            Most rounds
          </label>
          <select
            id="setting-rounds"
            className="field"
            value={rounds}
            disabled={locked}
            onChange={(event) => onLoop(Number(event.target.value))}
          >
            {Array.from({ length: MOST_ROUNDS }, (_, index) => index + 1).map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </select>
        </>
      )}
      <p id="setting-loop-hint" className="footnote">
        {writer === null
          ? 'Connect this critic to a Script step to send its notes back.'
          : `${name} writes the script again with the notes until it passes or the rounds run out. If none passes, the best one goes on.`}
      </p>
    </div>
  );
}

/** How a loop ended, in words. */
export function loopOutcome({ ended, kept, scores, max_rounds: most }: LoopResult): string | null {
  if (ended === 'passed') return `Passed in round ${scores.length} of ${most}.`;
  if (ended === 'limit' && kept !== null) {
    const rounds = most === 1 ? 'round' : 'rounds';
    return `No round passed in ${most} ${rounds}. Kept round ${kept}, the best score.`;
  }
  return null;
}
