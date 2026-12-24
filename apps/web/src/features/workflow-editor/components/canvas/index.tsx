import {
  type AriaLabelConfig,
  Background,
  type Connection,
  type Edge,
  type NodeChangeset,
  ReactFlow,
  ReactFlowProvider,
  useViewportStore,
} from '@xyflow/react';
import { useMemo, useState } from 'react';
import '@xyflow/react/dist/base.css';
import type { Step } from '@/core/api';
import { type Arrow, join, type NodeType, type Workflow } from '@/core/workflow-draft';
import { isPhone, MAX_ZOOM } from '../../helpers/viewport';
import type { Critique } from '../../services/critique-schemas';
import type { FullScreenState } from '../../services/full-screen';
import { CanvasArrow } from '../canvas-arrow';
import { CanvasNoteCard } from '../canvas-note';
import { CanvasStep } from '../canvas-step';
import { EditBar } from '../edit-bar';
import { ZoomBar } from '../zoom-bar';
import { arrowEdges, type CanvasNode, noteNodes, stepHeight, stepNodes } from './helpers';

export type CanvasEdits = {
  onAdd: (arrow: Arrow | null) => void;
  onUndo: (() => void) | null;
  onRedo: (() => void) | null;
  onTidyUp: () => void;
  onMove: (id: string, position: { x: number; y: number }) => void;
  onConnect: (arrow: Arrow) => void;
  onDeleteArrow: (arrow: Arrow) => void;
};

type Props = {
  workflow: Workflow;
  types: readonly NodeType[];
  steps: readonly Step[];
  critiques: Readonly<Record<string, Critique>>;
  unused: readonly string[];
  selected: string | null;
  fitted: number;
  onSelect: (id: string | null) => void;
  edits: CanvasEdits | null;
  fullScreen: FullScreenState;
  onFullScreen: () => void;
};

const NODE_TYPES = { step: CanvasStep, note: CanvasNoteCard };
const EDGE_TYPES = { arrow: CanvasArrow };
const OPEN = 'Press Enter to open it, Escape to close it.';
const EDIT = `${OPEN} Arrow keys move it, Delete deletes it.`;

function labels(isEditable: boolean): Partial<AriaLabelConfig> {
  const description = isEditable ? EDIT : OPEN;
  return {
    'node.a11yDescription.default': description,
    'node.a11yDescription.keyboardDisabled': description,
  };
}

export function Canvas(props: Props) {
  return (
    <ReactFlowProvider>
      <Flow {...props} />
    </ReactFlowProvider>
  );
}

type Drag = { id: string; position: { x: number; y: number } };

function useCanvasNodes(props: Props, isConnectable: boolean) {
  const { workflow, types, steps, critiques, unused, selected } = props;
  const nodes = useMemo(
    () => stepNodes({ workflow, types, steps, critiques, unused, selected, isConnectable }),
    [workflow, types, steps, critiques, unused, selected, isConnectable],
  );
  return useMemo(
    (): CanvasNode[] => [...nodes, ...noteNodes(workflow, selected)],
    [nodes, workflow, selected],
  );
}

function Flow(props: Props) {
  const { workflow, types, steps, selected, fitted, onSelect, edits } = props;
  const [drag, setDrag] = useState<Drag | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const byHand = useViewportStore((state) => !isPhone(state.width)) && edits !== null;
  const height = stepHeight(steps);
  const all = useCanvasNodes(props, byHand);
  const shown = all.map((node) =>
    node.id === drag?.id ? { ...node, position: drag.position } : node,
  );
  const edges = useMemo(() => {
    const edit = byHand && edits ? { onAdd: edits.onAdd, onDelete: edits.onDeleteArrow } : null;
    return arrowEdges({ workflow, types, selected, pointed, height, edit });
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
      ariaLabelConfig={labels(edits !== null)}
      className="light flow-tokens font-sans"
      minZoom={0.3}
      maxZoom={MAX_ZOOM}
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
      <Background gap={20} size={1.5} />
      <ZoomBar
        nodes={all}
        height={height}
        selected={selected}
        fitted={fitted}
        fullScreen={props.fullScreen}
        onFullScreen={props.onFullScreen}
      />
      {edits && <EditBar {...edits} onAdd={() => edits.onAdd(null)} />}
    </ReactFlow>
  );
}
