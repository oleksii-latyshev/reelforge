// From the API's workflow to what the canvas draws. Pure, so it is tested without a browser.

import type { Step, StepStatus } from '@/core/api';
import { sceneText } from '@/core/current-job';
import { formatMemory, formatSeconds } from '@/shared/helpers/format';
import type { NodeType, Workflow, WorkflowEdge, WorkflowNode } from './api.js';
import type { Critique } from './critique.js';

export const STEP_WIDTH = 176;
/** Without and with the status line that a job adds. */
export const STEP_HEIGHT = { idle: 72, run: 96 };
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

export type Connection = {
  id: string;
  source: string;
  target: string;
  /** The round limit of an arrow that closes a loop; null for any other. */
  rounds: number | null;
};

/**
 * The workflow's steps with their names and models and, for a job, how far each one is and what
 * each finished critic scored.
 */
export function canvasSteps(
  workflow: Workflow,
  types: NodeType[],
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

/** The step's title, numbered when it is not the first of its type ("Voice 2"). */
export function stepName(node: WorkflowNode, types: NodeType[]): string {
  const title = types.find((type) => type.type === node.type)?.title ?? node.type;
  const number = node.id.startsWith(`${node.type}-`) ? node.id.slice(node.type.length + 1) : '';
  return /^\d+$/.test(number) ? `${title} ${number}` : title;
}

/** What a screen reader says for a step. */
export function stepLabel({ title, subtitle, cloud, run }: CanvasStep): string {
  const status = run?.status === 'done' && run.detail !== 'Done' ? `Done, ${run.detail}` : null;
  return [title, subtitle, cloud ? 'cloud' : null, status ?? run?.detail]
    .filter((part) => part)
    .join(', ');
}

/**
 * One connection per pair of joined steps. A connection that a longer path already implies (the
 * script goes to almost every step) is left out, except at the selected step, which shows all.
 */
export function connections(workflow: Workflow, selected: string | null): Connection[] {
  const pairs = new Map<string, Connection>();
  for (const edge of workflow.edges) {
    const { source, target } = ends(edge);
    const id = `${source}-${target}`;
    pairs.set(id, { id, source, target, rounds: edge.max_rounds });
  }
  const all = [...pairs.values()];
  const next = nextSteps(workflow);
  return all.filter(
    ({ source, target, rounds }) =>
      rounds !== null ||
      source === selected ||
      target === selected ||
      !(next.get(source) ?? []).some((step) => step !== target && reaches(next, step, target)),
  );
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

/** Whether a run ends with a video: only a step that makes one gives it. */
export function makesVideo(workflow: Workflow, types: NodeType[]): boolean {
  return workflow.nodes.some((node) => {
    const type = types.find((candidate) => candidate.type === node.type);
    return Object.values(type?.outputs ?? {}).includes('Video');
  });
}

/** The step of a port written `node.port`. */
export function stepOf(port: string): string {
  return port.split('.')[0] ?? port;
}

function ends(edge: WorkflowEdge): { source: string; target: string } {
  return { source: stepOf(edge.from), target: stepOf(edge.to) };
}

/** Step → the steps it goes to, without the arrows that close a loop. */
export function nextSteps(workflow: Workflow): Map<string, string[]> {
  const next = new Map<string, string[]>();
  for (const edge of workflow.edges) {
    if (edge.max_rounds !== null) continue;
    const { source, target } = ends(edge);
    next.set(source, [...(next.get(source) ?? []), target]);
  }
  return next;
}

/** Whether `goal` is `start` or comes after it. */
export function reaches(next: Map<string, string[]>, start: string, goal: string): boolean {
  const seen = new Set<string>();
  const stack = [start];
  for (let step = stack.pop(); step !== undefined; step = stack.pop()) {
    if (step === goal) return true;
    if (seen.has(step)) continue;
    seen.add(step);
    stack.push(...(next.get(step) ?? []));
  }
  return false;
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
  steps: { position: { x: number; y: number }; width?: number; height?: number }[],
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
