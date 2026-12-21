import {
  BaseEdge,
  type Edge,
  EdgeLabelRenderer,
  type EdgeProps,
  getBezierPath,
} from '@xyflow/react';
import './workflow-arrow.css';

export type ArrowEdge = Edge<
  {
    /** "Script and Voice". */
    between: string;
    /** The pointer is on the arrow. */
    pointed: boolean;
    /** The round limit of an arrow back that closes a loop; null for any other. */
    rounds: number | null;
    /** Null while the graph cannot be changed. */
    edit: { onAdd: () => void; onDelete: () => void } | null;
  },
  'arrow'
>;

/** How far below the steps an arrow back runs, so it passes under both. */
const LOOP_DROP = 90;

export function WorkflowArrow({ data, markerEnd, style, ...ends }: EdgeProps<ArrowEdge>) {
  const rounds = data?.rounds ?? null;
  const [path, x, y] = rounds === null ? getBezierPath(ends) : loopPath(ends);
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
 * From the right of the step that sends back, under both steps, into the left of the step it goes
 * back to; and the point at its bottom for the label.
 */
function loopPath(ends: {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
}): [string, number, number] {
  const { sourceX, sourceY, targetX, targetY } = ends;
  const bottom = Math.max(sourceY, targetY) + LOOP_DROP;
  const path =
    `M ${sourceX} ${sourceY} C ${sourceX + 60} ${sourceY}, ${sourceX + 60} ${bottom}, ` +
    `${sourceX} ${bottom} L ${targetX} ${bottom} ` +
    `C ${targetX - 60} ${bottom}, ${targetX - 60} ${targetY}, ${targetX} ${targetY}`;
  return [path, (sourceX + targetX) / 2, bottom];
}
