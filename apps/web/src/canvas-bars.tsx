import { Panel, useReactFlow, useViewportStore } from '@xyflow/react';
import { useEffect } from 'react';
import './canvas-bars.css';
import { fitViewport, freeArea, reveal } from './workflow-graph.js';
import type { CanvasNode } from './workflow-note.js';

type ZoomBarProps = {
  nodes: CanvasNode[];
  height: number;
  selected: string | null;
  /** Shows the whole graph again whenever it changes. */
  fitted: number;
};

export function ZoomBar({ nodes, height, selected, fitted }: ZoomBarProps) {
  const { zoomIn, zoomOut, getViewport, setViewport } = useReactFlow();
  const zoom = useViewportStore((state) => state.transform[2]);
  const canvasWidth = useViewportStore((state) => state.width);
  const canvasHeight = useViewportStore((state) => state.height);

  function showAll(): void {
    void setViewport(fitViewport(nodes, height, { width: canvasWidth, height: canvasHeight }));
  }

  // Fits once the canvas has a size and again when that size changes, not on status updates.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `nodes` change with every status.
  useEffect(() => {
    if (canvasWidth > 0 && canvasHeight > 0) showAll();
  }, [canvasWidth, canvasHeight, fitted]);

  // The panel opens over the graph, so the step it belongs to is moved out from under it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new selection moves the graph.
  useEffect(() => {
    const step = nodes.find((node) => node.id === selected);
    if (!step || canvasWidth === 0) return;
    const free = freeArea({ width: canvasWidth, height: canvasHeight });
    void setViewport(reveal(step.position, step.height ?? height, getViewport(), free), {
      duration: 200,
    });
  }, [selected]);

  return (
    <Panel position="bottom-left" className="canvas-bar">
      <button type="button" aria-label="Zoom out" onClick={() => void zoomOut()}>
        −
      </button>
      <span className="zoom-value">{Math.round(zoom * 100)}%</span>
      <button type="button" aria-label="Zoom in" onClick={() => void zoomIn()}>
        +
      </button>
      <button type="button" onClick={showAll}>
        Fit
      </button>
    </Panel>
  );
}

export type EditBarProps = {
  onAdd: () => void;
  /** Null when there is nothing to take back or repeat. */
  onUndo: (() => void) | null;
  onRedo: (() => void) | null;
  onTidyUp: () => void;
};

export function EditBar({ onAdd, onUndo, onRedo, onTidyUp }: EditBarProps) {
  return (
    <Panel position="top-left" className="canvas-bar">
      <button type="button" className="canvas-bar-main" onClick={onAdd}>
        Add
      </button>
      <button type="button" aria-label="Undo" aria-disabled={!onUndo} onClick={() => onUndo?.()}>
        <Turn path="M6 3.5L3 6.5l3 3M3.5 6.5H10a3 3 0 010 6H7" />
      </button>
      <button type="button" aria-label="Redo" aria-disabled={!onRedo} onClick={() => onRedo?.()}>
        <Turn path="M10 3.5l3 3-3 3M12.5 6.5H6a3 3 0 000 6h3" />
      </button>
      <button type="button" onClick={onTidyUp}>
        Tidy up
      </button>
    </Panel>
  );
}

function Turn({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}
