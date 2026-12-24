import { type Edge, MarkerType, type Node } from '@xyflow/react';
import type { Step } from '@/core/api';
import {
  type Arrow,
  canvasId,
  connections,
  missing,
  NOTE_SIZE,
  type NodeType,
  STEP_HEIGHT,
  STEP_WIDTH,
  type Workflow,
} from '@/core/workflow-draft';
import { type CanvasStep, canvasSteps, stepLabel } from '../../helpers/canvas-steps';
import { carried } from '../../helpers/carried';
import { lookOf } from '../../helpers/step-look';
import type { Critique } from '../../services/critique-schemas';

export const UNUSED = 'Nothing uses it';
const NODE_CLASS =
  'cursor-pointer rounded-list focus-visible:outline-3 focus-visible:outline-action/50 focus-visible:outline-offset-2';

type StepData = CanvasStep & {
  needs: string | null;
  unused: boolean;
  takes: boolean;
  gives: boolean;
  connectable: boolean;
};
export type StepNode = Node<StepData, 'step'>;
export type NoteNode = Node<{ text: string }, 'note'>;
export type CanvasNode = StepNode | NoteNode;

export type ArrowEdge = Edge<
  {
    between: string;
    pointed: boolean;
    rounds: number | null;
    label: string | null;
    color: string;
    height: number;
    edit: { onAdd: () => void; onDelete: () => void } | null;
  },
  'arrow'
>;

type StepsInput = {
  readonly workflow: Workflow;
  readonly types: readonly NodeType[];
  readonly steps: readonly Step[];
  readonly critiques: Readonly<Record<string, Critique>>;
  readonly unused: readonly string[];
  readonly selected: string | null;
  readonly isConnectable: boolean;
};

export function stepHeight(steps: readonly Step[]): number {
  return steps.length > 0 ? STEP_HEIGHT.run : STEP_HEIGHT.idle;
}

export function stepNodes(input: StepsInput): StepNode[] {
  const { workflow, types, steps, critiques, unused, selected, isConnectable } = input;
  const needs = missing(workflow, types);
  const height = stepHeight(steps);
  return canvasSteps(workflow, types, steps, critiques).map((step): StepNode => {
    const type = types.find((candidate) => candidate.type === step.type);
    const need = needs.get(step.id) ?? null;
    const idle = unused.includes(step.id) && !need && !step.run;
    return {
      id: step.id,
      type: 'step',
      className: NODE_CLASS,
      position: step.position,
      data: {
        ...step,
        needs: need,
        unused: idle,
        takes: Object.keys(type?.inputs ?? {}).length > 0,
        gives: Object.keys(type?.outputs ?? {}).length > 0,
        connectable: isConnectable,
      },
      width: STEP_WIDTH,
      height,
      measured: { width: STEP_WIDTH, height },
      selected: step.id === selected,
      ariaLabel: [stepLabel(step), need, idle ? UNUSED : null].filter((part) => part).join('. '),
    };
  });
}

export function noteNodes(workflow: Workflow, selected: string | null): NoteNode[] {
  return workflow.notes.map((note) => {
    const id = canvasId(note);
    return {
      id,
      type: 'note',
      className: NODE_CLASS,
      position: note.position,
      data: { text: note.text },
      ...NOTE_SIZE,
      measured: NOTE_SIZE,
      connectable: false,
      selected: id === selected,
      ariaLabel: `Note: ${note.text.trim() || 'empty'}`,
    };
  });
}

function roundsLabel(rounds: number): string {
  return `Up to ${rounds} ${rounds === 1 ? 'round' : 'rounds'}`;
}

type ArrowsInput = {
  readonly workflow: Workflow;
  readonly types: readonly NodeType[];
  readonly selected: string | null;
  readonly pointed: string | null;
  readonly height: number;
  readonly edit: {
    readonly onAdd: (arrow: Arrow) => void;
    readonly onDelete: (arrow: Arrow) => void;
  } | null;
};

export function arrowEdges(input: ArrowsInput): ArrowEdge[] {
  const { workflow, types, selected, pointed, height, edit } = input;
  const names = new Map(canvasSteps(workflow, types, []).map(({ id, title }) => [id, title]));
  const makers = new Map(
    workflow.nodes.map(({ id, type }) => [id, types.find((known) => known.type === type)]),
  );
  return connections(workflow, selected).map(({ id, source, target, rounds }): ArrowEdge => {
    const active = source === selected || target === selected || id === pointed;
    const color = active
      ? 'var(--color-action)'
      : `var(--color-ink-${lookOf(makers.get(source)?.type ?? '').tone})`;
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
        label: rounds === null ? carried(makers.get(source)) : roundsLabel(rounds),
        color,
        height,
        edit:
          edit && rounds === null
            ? { onAdd: () => edit.onAdd(arrow), onDelete: () => edit.onDelete(arrow) }
            : null,
      },
    };
  });
}
