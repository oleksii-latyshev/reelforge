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
    /** Null while the graph cannot be changed. */
    edit: { onAdd: () => void; onDelete: () => void } | null;
  },
  'arrow'
>;

export function WorkflowArrow({ data, markerEnd, style, ...ends }: EdgeProps<ArrowEdge>) {
  const [path, x, y] = getBezierPath(ends);
  return (
    <>
      <BaseEdge path={path} {...(markerEnd ? { markerEnd } : {})} {...(style ? { style } : {})} />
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
