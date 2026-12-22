// From the API's workflow to what the canvas draws. Pure, so it is tested without a browser.

import type { Step, StepStatus } from '@/core/api';
import { sceneText } from '@/core/current-job';
import { type NodeType, STEP_WIDTH, stepName, stepOf, type Workflow } from '@/core/workflow-draft';
import { formatMemory, formatSeconds } from '@/shared/helpers/format';
import type { Critique } from './critique.js';

const MARGIN = 32;
const EDGE = 16;
/** The room the editing bar takes above a step. */
const BAR = 72;
/** And the zoom bar below one, where no panel covers it. */
const ZOOM_BAR = 56;
/** The same sizes as step-panel.css. */
const PANEL = { width: 320, sheetBelow: 640, sheetShare: 0.6 };
/** Below this the step names are too small to read, so a wide graph is panned instead. */
export const MIN_READABLE_ZOOM = 0.7;

export type CanvasStep = {
  id: string;
  type: string;
  title: string;
  /** The model the step runs on, or the topic of the topic step. */
  subtitle: string | null;
  cloud: boolean;
  position: { x: number; y: number };
  run: { status: StepStatus; detail: string } | null;
};

type Size = { width: number; height: number };
type Viewport = { x: number; y: number; zoom: number };

/**
 * The workflow's steps with their names and models and, for a job, how far each one is and what
 * each finished critic scored.
 */
export function canvasSteps(
  workflow: Workflow,
  types: readonly NodeType[],
  steps: readonly Step[],
  critiques: Record<string, Critique> = {},
): CanvasStep[] {
  const rounds = loopRounds(workflow);
  return workflow.nodes.map((node) => {
    const type = types.find((candidate) => candidate.type === node.type);
    const provider = type?.providers.find((candidate) => candidate.id === node.params.provider);
    const step = steps.find((candidate) => candidate.name === node.id);
    const text = typeof node.params.text === 'string' ? node.params.text : '';
    return {
      id: node.id,
      type: node.type,
      title: stepName(node, types),
      subtitle: provider?.title ?? (text || null),
      cloud: provider !== undefined && !provider.local,
      position: node.position,
      run: step
        ? { status: step.status, detail: runDetail(step, critiques[node.id], rounds.get(node.id)) }
        : null,
    };
  });
}

/**
 * The status in a word or, once the step is measured, its time and peak memory. A critic shows its
 * score and time instead, since both do not fit beside the memory.
 */
export function runDetail(step: Step, critique?: Critique, rounds?: number): string {
  switch (step.status) {
    case 'pending':
      return 'Waiting';
    case 'waiting':
      return 'Needs your review';
    case 'running':
      if (rounds !== undefined && step.round !== null) return `Round ${step.round} of ${rounds}`;
      return capitalize(sceneText(step) ?? 'running');
    case 'skipped':
      return 'Skipped';
    case 'failed':
      return 'Failed';
    case 'done': {
      if (critique) {
        const time = step.seconds === null ? null : formatSeconds(step.seconds);
        return [`${critique.score} of 10`, time].filter((part) => part !== null).join(' · ');
      }
      const measured = [
        step.seconds === null ? null : formatSeconds(step.seconds),
        step.peak_memory_mb === null ? null : formatMemory(step.peak_memory_mb),
      ].filter((part) => part !== null);
      return measured.join(' · ') || 'Done';
    }
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** What a screen reader says for a step. */
export function stepLabel({ title, subtitle, cloud, run }: CanvasStep): string {
  const status = run?.status === 'done' && run.detail !== 'Done' ? `Done, ${run.detail}` : null;
  return [title, subtitle, cloud ? 'cloud' : null, status ?? run?.detail]
    .filter((part) => part)
    .join(', ');
}

/** The round limit of every step in a loop, by step id: the critic and the step it sends back to. */
export function loopRounds(workflow: Workflow): Map<string, number> {
  return new Map(
    workflow.edges.flatMap((edge): [string, number][] =>
      edge.max_rounds === null
        ? []
        : [
            [stepOf(edge.from), edge.max_rounds],
            [stepOf(edge.to), edge.max_rounds],
          ],
    ),
  );
}

/** Too narrow for the panel beside the graph: it opens as a sheet over it. */
export function isPhone(canvasWidth: number): boolean {
  return canvasWidth < PANEL.sheetBelow;
}

/** The part of the canvas the step panel leaves free: beside it, or above it on a phone. */
export function freeArea(canvas: Size): Size {
  return isPhone(canvas.width)
    ? { width: canvas.width, height: canvas.height * (1 - PANEL.sheetShare) }
    : { width: canvas.width - PANEL.width, height: canvas.height - ZOOM_BAR };
}

/** The viewport moved as little as needed to show a step in the free area. */
export function reveal(
  position: { x: number; y: number },
  stepHeight: number,
  viewport: Viewport,
  free: Size,
): Viewport {
  const shift = (start: number, size: number, room: number, first: number) => {
    const end = Math.min(0, room - EDGE - (start + size));
    return start + end < first ? first - start : end;
  };
  const { x, y, zoom } = viewport;
  return {
    x: x + shift(x + position.x * zoom, STEP_WIDTH * zoom, free.width, EDGE),
    y: y + shift(y + position.y * zoom, stepHeight * zoom, free.height, BAR),
    zoom,
  };
}

/** The whole graph in the middle or, when that is too small to read, its start at the left. */
export function fitViewport(
  steps: readonly {
    readonly position: { readonly x: number; readonly y: number };
    readonly width?: number;
    readonly height?: number;
  }[],
  stepHeight: number,
  canvas: Size,
): Viewport {
  if (steps.length === 0) return { x: 0, y: 0, zoom: 1 };
  const xs = steps.map((step) => step.position.x);
  const ys = steps.map((step) => step.position.y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const width =
    Math.max(...steps.map(({ position, width = STEP_WIDTH }) => position.x + width)) - left;
  const height =
    Math.max(...steps.map(({ position, height = stepHeight }) => position.y + height)) - top;
  const whole = Math.min(
    (canvas.width - 2 * MARGIN) / width,
    (canvas.height - 2 * MARGIN) / height,
  );
  const zoom = Math.min(1, Math.max(MIN_READABLE_ZOOM, whole));
  return {
    x: Math.max(MARGIN, (canvas.width - width * zoom) / 2) - left * zoom,
    y: Math.max(MARGIN, (canvas.height - height * zoom) / 2) - top * zoom,
    zoom,
  };
}
