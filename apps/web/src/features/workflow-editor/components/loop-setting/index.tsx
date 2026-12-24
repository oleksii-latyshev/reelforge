import {
  type NodeType,
  stepName,
  type Workflow,
  type WorkflowNode,
  writerOf,
} from '@/core/workflow-draft';
import { CheckInput } from '@/shared/ui/check-input';
import { Footnote } from '@/shared/ui/footnote';
import { Select } from '@/shared/ui/select';
import { loopEdgeOf } from '../../helpers/finished-critics';

const MOST_ROUNDS = 10;
const DEFAULT_ROUNDS = 3;

const SCRIPT_LOOP = {
  back: 'Send the notes back to',
  connect: 'Connect this critic to a Script step to send its notes back.',
  hint: 'writes the script again with the notes until it passes or the rounds run out. If none passes, the best one goes on.',
};

const FRAME_LOOP = {
  back: 'Send weak frames back to',
  connect: 'Connect this critic to a Keyframes step to send weak frames back.',
  hint: 'draws only the weak frames again until they pass or the rounds run out. The best drawing of each scene goes on.',
};

type Props = {
  workflow: Workflow;
  types: readonly NodeType[];
  node: WorkflowNode;
  isLocked: boolean;
  onLoop: (rounds: number | null) => void;
};

export function LoopSetting({ workflow, types, node, isLocked, onLoop }: Props) {
  const writer = writerOf(workflow, types, node.id);
  const rounds = loopEdgeOf(workflow, node.id)?.max_rounds ?? null;
  const writerNode = workflow.nodes.find((candidate) => candidate.id === writer);
  const name = writerNode ? stepName(writerNode, types) : 'the step it reads';
  const words = node.type === 'frame-critic' ? FRAME_LOOP : SCRIPT_LOOP;
  return (
    <div className="grid gap-2">
      <label className="flex items-center gap-2" htmlFor="setting-loop">
        <CheckInput
          id="setting-loop"
          type="checkbox"
          checked={rounds !== null}
          disabled={isLocked || writer === null}
          aria-describedby="setting-loop-hint"
          onChange={(event) => onLoop(event.target.checked ? DEFAULT_ROUNDS : null)}
        />
        <span className="text-footnote font-semibold">
          {words.back} {name}
        </span>
      </label>
      {rounds !== null && (
        <>
          <label className="text-footnote font-semibold" htmlFor="setting-rounds">
            Most rounds
          </label>
          <Select
            id="setting-rounds"
            value={rounds}
            disabled={isLocked}
            onChange={(event) => onLoop(Number(event.target.value))}
          >
            {Array.from({ length: MOST_ROUNDS }, (_, index) => index + 1).map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </Select>
        </>
      )}
      <Footnote id="setting-loop-hint">
        {writer === null ? words.connect : `${name} ${words.hint}`}
      </Footnote>
    </div>
  );
}
