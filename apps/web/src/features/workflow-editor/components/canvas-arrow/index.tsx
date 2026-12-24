import { BaseEdge, EdgeLabelRenderer, type EdgeProps, getBezierPath } from '@xyflow/react';
import { ToolButton } from '@/shared/ui/tool-button';
import type { ArrowEdge } from '../canvas/helpers';
import { arrowLabel } from '../canvas/styles';
import { labelSpot, loopPath, stackedPath } from './helpers';

function at(x: number, y: number) {
  return { transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` };
}

export function CanvasArrow({ data, markerEnd, style, ...ends }: EdgeProps<ArrowEdge>) {
  const halfHeight = (data?.height ?? 0) / 2;
  const isLoop = typeof data?.rounds === 'number';
  const [path, x, y] =
    stackedPath(ends, halfHeight, isLoop) ??
    (isLoop ? loopPath(ends, halfHeight) : getBezierPath(ends));
  const spot = labelSpot(ends, x, y);
  return (
    <>
      <BaseEdge path={path} {...(markerEnd ? { markerEnd } : {})} {...(style ? { style } : {})} />
      {data?.label && (
        <EdgeLabelRenderer>
          <div
            className={arrowLabel({ place: spot.place })}
            style={{ ...at(spot.x, spot.y), color: data.color }}
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
      {data?.edit && (
        <ArrowTools
          between={data.between}
          isPointed={data.pointed}
          place={at(x, y)}
          {...data.edit}
        />
      )}
    </>
  );
}

type ToolsProps = {
  between: string;
  isPointed: boolean;
  place: { transform: string };
  onAdd: () => void;
  onDelete: () => void;
};

function ArrowTools({ between, isPointed, place, onAdd, onDelete }: ToolsProps) {
  const shown = isPointed ? 'opacity-100' : 'opacity-0';
  return (
    <EdgeLabelRenderer>
      <div
        className={`nodrag nopan bg-surface shadow-arrow-tools pointer-events-auto absolute flex rounded-full focus-within:opacity-100 hover:opacity-100 ${shown}`}
        style={place}
      >
        <ToolButton
          size="mini"
          tone="accent"
          aria-label={`Add a step between ${between}`}
          title="Add a step here"
          onClick={onAdd}
        >
          +
        </ToolButton>
        <ToolButton
          size="mini"
          tone="accent"
          tabIndex={-1}
          aria-label={`Delete the connection between ${between}`}
          title="Delete this connection"
          onClick={onDelete}
        >
          ×
        </ToolButton>
      </div>
    </EdgeLabelRenderer>
  );
}
