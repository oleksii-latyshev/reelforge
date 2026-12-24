import { useAtomValue } from '@effect/atom-react';
import { Panel, useReactFlow, useViewportStore } from '@xyflow/react';
import { useEffect } from 'react';
import { canvasVersionAtom } from '@/core/workflow-draft';
import { ToolButton } from '@/shared/ui/tool-button';
import { fitViewport, freeArea, reveal } from '../../helpers/viewport';
import type { FullScreenState } from '../../services/full-screen';
import type { CanvasNode } from '../canvas/helpers';

type Props = {
  nodes: CanvasNode[];
  height: number;
  selected: string | null;
  fitted: number;
  fullScreen: FullScreenState;
  onFullScreen: () => void;
};

export function ZoomBar({ nodes, height, selected, fitted, fullScreen, onFullScreen }: Props) {
  const { zoomIn, zoomOut, getViewport, setViewport } = useReactFlow();
  const opened = useAtomValue(canvasVersionAtom);
  const zoom = useViewportStore((state) => state.transform[2]);
  const canvasWidth = useViewportStore((state) => state.width);
  const canvasHeight = useViewportStore((state) => state.height);

  function showAll(): void {
    void setViewport(fitViewport(nodes, height, { width: canvasWidth, height: canvasHeight }));
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: a status update must not move the graph.
  useEffect(() => {
    if (canvasWidth > 0 && canvasHeight > 0) showAll();
  }, [canvasWidth, canvasHeight, fitted, opened]);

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
    <Panel
      position="bottom-left"
      className="rounded-list bg-surface shadow-node flex items-center gap-1 p-1"
    >
      <ToolButton aria-label="Zoom out" onClick={() => void zoomOut()}>
        −
      </ToolButton>
      <span className="text-footnote min-w-10 text-center tabular-nums">
        {Math.round(zoom * 100)}%
      </span>
      <ToolButton aria-label="Zoom in" onClick={() => void zoomIn()}>
        +
      </ToolButton>
      <ToolButton onClick={showAll}>Fit</ToolButton>
      {fullScreen !== 'unavailable' && (
        <ToolButton onClick={onFullScreen}>
          {fullScreen === 'on' ? 'Exit full screen' : 'Full screen'}
        </ToolButton>
      )}
    </Panel>
  );
}
