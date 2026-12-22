import {
  BaseEdge,
  type Edge,
  EdgeLabelRenderer,
  type EdgeProps,
  getBezierPath,
} from '@xyflow/react';
import './workflow-arrow.css';
import { STEP_WIDTH } from '@/core/workflow-draft';

export type ArrowEdge = Edge<
  {
    /** "Script and Voice". */
    between: string;
    /** The pointer is on the arrow. */
    pointed: boolean;
    /** The round limit of an arrow back that closes a loop; null for any other. */
    rounds: number | null;
    /** The height of a step, so an arrow back can leave and enter at the bottom. */
    height: number;
    /** Null while the graph cannot be changed. */
    edit: { onAdd: () => void; onDelete: () => void } | null;
  },
  'arrow'
>;

/** How far below the steps an arrow back dips: into the gap above the row under them. */
const LOOP_DROP = 32;

export function WorkflowArrow({ data, markerEnd, style, ...ends }: EdgeProps<ArrowEdge>) {
  const rounds = data?.rounds ?? null;
  const [path, x, y] =
    rounds === null ? getBezierPath(ends) : loopPath(ends, (data?.height ?? 0) / 2);
  return (
    <>
      <BaseEdge path={path} {...(markerEnd ? { markerEnd } : {})} {...(style ? { style } : {})} />
      {rounds !== null && (
        <EdgeLabelRenderer>
          <div
            className="arrow-rounds"
            style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
          >
            Up to {rounds} {rounds === 1 ? 'round' : 'rounds'}
          </div>
        </EdgeLabelRenderer>
      )}
      {data?.edit && (
        <EdgeLabelRenderer>
          <div
            className="arrow-tools nodrag nopan"
            data-pointed={data.pointed}
            style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
          >
            <button
              type="button"
              aria-label={`Add a step between ${data.between}`}
              title="Add a step here"
              onClick={data.edit.onAdd}
            >
              +
            </button>
            {/* Not a tab stop: from the keyboard, the step panel disconnects an input. */}
            <button
              type="button"
              tabIndex={-1}
              aria-label={`Delete the connection between ${data.between}`}
              title="Delete this connection"
              onClick={data.edit.onDelete}
            >
              ×
            </button>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

/**
 * From the bottom of the step that sends back to the bottom of the step it goes back to, dipping
 * below both; and the point at its lowest for the label. The ends are the side handles, so the
 * bottom middle is half a step's width in and half its height down.
 */
function loopPath(
  ends: { sourceX: number; sourceY: number; targetX: number; targetY: number },
  half: number,
): [string, number, number] {
  const from = { x: ends.sourceX - STEP_WIDTH / 2, y: ends.sourceY + half };
  const to = { x: ends.targetX + STEP_WIDTH / 2, y: ends.targetY + half };
  const low = Math.max(from.y, to.y) + LOOP_DROP;
  const path = `M ${from.x} ${from.y} C ${from.x} ${low}, ${to.x} ${low}, ${to.x} ${to.y}`;
  return [path, (from.x + to.x) / 2, (from.y + to.y) / 2 + (LOOP_DROP * 3) / 4];
}
