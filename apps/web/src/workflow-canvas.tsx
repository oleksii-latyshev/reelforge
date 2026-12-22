import {
  type AriaLabelConfig,
  Background,
  type Connection,
  type Edge,
  MarkerType,
  type NodeChangeset,
  ReactFlow,
  ReactFlowProvider,
  useViewportStore,
} from '@xyflow/react';
import { useMemo, useState } from 'react';
import '@xyflow/react/dist/base.css';
import './workflow.css';
import type { Step } from '@/core/api';
import {
  type Arrow,
  connections,
  join,
  missing,
  type NodeType,
  STEP_HEIGHT,
  STEP_WIDTH,
  type Workflow,
} from '@/core/workflow-draft';
import { EditBar, type EditBarProps, ZoomBar } from './canvas-bars.js';
import type { Critique } from './critique.js';
import { type ArrowEdge, WorkflowArrow } from './workflow-arrow.js';
import { canvasSteps, isPhone, stepLabel } from './workflow-graph.js';
import { type CanvasNode, noteNode, WorkflowNote } from './workflow-note.js';
import { type StepNode, UNUSED, WorkflowStep } from './workflow-step.js';

/** What the canvas can do to the graph. */
export type CanvasEdits = Omit<EditBarProps, 'onAdd'> & {
  /** Opens the library, for a place on an arrow or with null for anywhere. */
  onAdd: (arrow: Arrow | null) => void;
  onMove: (id: string, position: { x: number; y: number }) => void;
  onConnect: (arrow: Arrow) => void;
  onDeleteArrow: (arrow: Arrow) => void;
};

type Props = {
  workflow: Workflow;
  types: readonly NodeType[];
  /** The steps of the job that runs the workflow; empty before a job. */
  steps: readonly Step[];
  /** What the job's finished critics scored, by step id. */
  critiques: Record<string, Critique>;
  /** The steps whose result nothing uses. */
  unused: readonly string[];
  selected: string | null;
  fitted: number;
  onSelect: (id: string | null) => void;
  /** Null while the job runs: the graph is only shown. */
  edits: CanvasEdits | null;
};

const NODE_TYPES = { step: WorkflowStep, note: WorkflowNote };
const EDGE_TYPES = { arrow: WorkflowArrow };
const OPEN = 'Press Enter to open it, Escape to close it.';
const EDIT = `${OPEN} Arrow keys move it, Delete deletes it.`;
const LABELS = (editable: boolean): Partial<AriaLabelConfig> => ({
  'node.a11yDescription.default': editable ? EDIT : OPEN,
  'node.a11yDescription.keyboardDisabled': editable ? EDIT : OPEN,
});

export function WorkflowCanvas(props: Props) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}

function Canvas(props: Props) {
  const { workflow, types, steps, critiques, unused, selected, fitted, onSelect, edits } = props;
  const [drag, setDrag] = useState<{ id: string; position: { x: number; y: number } } | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  // A finger drags the canvas on a phone; the panel connects the steps there.
  const byHand = useViewportStore((state) => !isPhone(state.width)) && edits !== null;
  const height = steps.length > 0 ? STEP_HEIGHT.run : STEP_HEIGHT.idle;

  const nodes = useMemo(() => {
    const needs = missing(workflow, types);
    return canvasSteps(workflow, types, steps, critiques).map((step): StepNode => {
      const type = types.find((candidate) => candidate.type === step.type);
      const need = needs.get(step.id) ?? null;
      const idle = unused.includes(step.id) && !need && !step.run;
      return {
        id: step.id,
        type: 'step',
        position: step.position,
        data: {
          ...step,
          needs: need,
          unused: idle,
          takes: Object.keys(type?.inputs ?? {}).length > 0,
          gives: Object.keys(type?.outputs ?? {}).length > 0,
          connectable: byHand,
        },
        width: STEP_WIDTH,
        height,
        // Known ahead, so a status update does not make React Flow hide and measure the node.
        measured: { width: STEP_WIDTH, height },
        selected: step.id === selected,
        ariaLabel: [stepLabel(step), need, idle ? UNUSED : null].filter((part) => part).join('. '),
      };
    });
  }, [workflow, types, steps, critiques, unused, selected, height, byHand]);
  const all = useMemo(
    (): CanvasNode[] => [...nodes, ...workflow.notes.map((note) => noteNode(note, selected))],
    [nodes, workflow.notes, selected],
  );
  const shown = all.map((node) =>
    node.id === drag?.id ? { ...node, position: drag.position } : node,
  );

  const edges = useMemo(() => {
    const names = new Map(canvasSteps(workflow, types, []).map(({ id, title }) => [id, title]));
    return connections(workflow, selected).map(({ id, source, target, rounds }): ArrowEdge => {
      const active = source === selected || target === selected || id === pointed;
      const color = active ? 'var(--action)' : 'var(--edge)';
      const arrow = { source, target };
      return {
        id,
        source,
        target,
        type: 'arrow',
        style: {
          stroke: color,
          strokeWidth: 1.5,
          ...(rounds === null ? {} : { strokeDasharray: '5 4' }),
        },
        markerEnd: { type: MarkerType.ArrowClosed, color, width: 16, height: 16 },
        data: {
          between: `${names.get(source)} and ${names.get(target)}`,
          pointed: id === pointed,
          rounds,
          height,
          // The critic's panel sends the notes back or stops it; a step has no place in a loop.
          edit:
            byHand && edits && rounds === null
              ? { onAdd: () => edits.onAdd(arrow), onDelete: () => edits.onDeleteArrow(arrow) }
              : null,
        },
      };
    });
  }, [workflow, types, selected, pointed, byHand, edits, height]);

  function onNodesChange(changes: NodeChangeset<CanvasNode>): void {
    const made = all.flatMap((node) => changes.getForNode(node.id));
    const moved = made.find((change) => change.type === 'position' && change.dragging);
    if (moved?.type === 'position' && moved.position) {
      setDrag({ id: moved.id, position: moved.position });
    }
    const marks = made.filter((change) => change.type === 'select');
    const chosen = marks.find((change) => change.selected);
    if (chosen) onSelect(chosen.id);
    else if (marks.some((change) => change.id === selected)) onSelect(null);
  }

  function canConnect({ source, target }: Connection | Edge): boolean {
    return join(workflow, types, { source, target }) !== null;
  }

  return (
    <ReactFlow
      nodes={shown}
      edges={edges}
      nodeTypes={NODE_TYPES}
      edgeTypes={EDGE_TYPES}
      onNodesChange={onNodesChange}
      onNodeDragStop={(_event, node) => {
        setDrag(null);
        edits?.onMove(node.id, node.position);
      }}
      onEdgeMouseEnter={(_event, edge) => setPointed(edge.id)}
      onEdgeMouseLeave={() => setPointed(null)}
      isValidConnection={canConnect}
      onConnect={({ source, target }) => edits?.onConnect({ source, target })}
      connectionRadius={60}
      connectOnClick={false}
      ariaLabelConfig={LABELS(edits !== null)}
      className="light"
      minZoom={0.3}
      maxZoom={1.5}
      snapToGrid
      snapGrid={[20, 20]}
      nodesDraggable={byHand}
      nodesConnectable={byHand}
      selectNodesOnDrag={false}
      selectionKeyCode={null}
      multiSelectionKeyCode={null}
      edgesFocusable={false}
      deleteKeyCode={null}
      elevateNodesOnSelect={false}
      panOnScroll
    >
      <Background gap={20} size={1.5} color="var(--canvas-dot)" />
      <ZoomBar nodes={all} height={height} selected={selected} fitted={fitted} />
      {edits && <EditBar {...edits} onAdd={() => edits.onAdd(null)} />}
    </ReactFlow>
  );
}
