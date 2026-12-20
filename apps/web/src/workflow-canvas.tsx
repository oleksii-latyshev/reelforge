import {
  type AriaLabelConfig,
  Background,
  type Edge,
  MarkerType,
  type NodeChangeset,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewportStore,
} from '@xyflow/react';
import { useEffect, useMemo, useState } from 'react';
import '@xyflow/react/dist/base.css';
import './workflow.css';
import type { NodeType, Step, Workflow } from './api.js';
import {
  canvasSteps,
  connections,
  fitViewport,
  STEP_HEIGHT,
  STEP_WIDTH,
  stepLabel,
} from './workflow-graph.js';
import { type StepNode, WorkflowStep } from './workflow-step.js';

type Props = {
  workflow: Workflow;
  types: NodeType[];
  /** The steps of the job that runs the workflow; empty before a job. */
  steps: Step[];
};

const NODE_TYPES = { step: WorkflowStep };
const LABELS: Partial<AriaLabelConfig> = {
  'node.a11yDescription.default':
    'Press Enter to show every connection of this step, Escape to hide them.',
  'node.a11yDescription.keyboardDisabled':
    'Press Enter to show every connection of this step, Escape to hide them.',
};

export function WorkflowCanvas(props: Props) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}

function Canvas({ workflow, types, steps }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const height = steps.length > 0 ? STEP_HEIGHT.run : STEP_HEIGHT.idle;

  const nodes = useMemo(
    () =>
      canvasSteps(workflow, types, steps).map(
        (step): StepNode => ({
          id: step.id,
          type: 'step',
          position: step.position,
          data: step,
          width: STEP_WIDTH,
          height,
          // Known ahead, so a status update does not make React Flow hide and measure the node.
          measured: { width: STEP_WIDTH, height },
          selected: step.id === selected,
          ariaLabel: stepLabel(step),
        }),
      ),
    [workflow, types, steps, selected, height],
  );
  const edges = useMemo(
    () =>
      connections(workflow, selected).map((connection): Edge => {
        const active = connection.source === selected || connection.target === selected;
        const color = active ? 'var(--action)' : 'var(--edge)';
        return {
          ...connection,
          style: { stroke: color, strokeWidth: 1.5 },
          markerEnd: { type: MarkerType.ArrowClosed, color, width: 16, height: 16 },
        };
      }),
    [workflow, selected],
  );

  function onNodesChange(changes: NodeChangeset<StepNode>): void {
    let next = selected;
    for (const change of workflow.nodes.flatMap((node) => changes.getForNode(node.id))) {
      if (change.type !== 'select') continue;
      if (change.selected) next = change.id;
      else if (next === change.id) next = null;
    }
    setSelected(next);
  }

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={NODE_TYPES}
      onNodesChange={onNodesChange}
      ariaLabelConfig={LABELS}
      className="light"
      minZoom={0.3}
      maxZoom={1.5}
      nodesDraggable={false}
      nodesConnectable={false}
      edgesFocusable={false}
      deleteKeyCode={null}
      elevateNodesOnSelect={false}
      panOnScroll
    >
      <Background gap={20} size={1.5} color="var(--canvas-dot)" />
      <ZoomBar nodes={nodes} height={height} />
    </ReactFlow>
  );
}

function ZoomBar({ nodes, height }: { nodes: StepNode[]; height: number }) {
  const { zoomIn, zoomOut, setViewport } = useReactFlow();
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
  }, [canvasWidth, canvasHeight]);

  return (
    <Panel position="bottom-left" className="zoom-bar">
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
