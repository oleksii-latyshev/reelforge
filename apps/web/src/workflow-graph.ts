// From the API's workflow to what the canvas draws. Pure, so it is tested without a browser.

import type { NodeType, Step, StepStatus, Workflow, WorkflowEdge } from './api.js';
import { formatMemory, formatSeconds } from './job-state.js';

export const STEP_WIDTH = 176;
/** Without and with the status line that a job adds. */
export const STEP_HEIGHT = { idle: 72, run: 96 };
const MARGIN = 32;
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

export type Connection = { id: string; source: string; target: string };

/** The workflow's steps with their names and models and, for a job, how far each one is. */
export function canvasSteps(workflow: Workflow, types: NodeType[], steps: Step[]): CanvasStep[] {
  return workflow.nodes.map((node) => {
    const type = types.find((candidate) => candidate.type === node.type);
    const provider = type?.providers.find((candidate) => candidate.id === node.params.provider);
    const step = steps.find((candidate) => candidate.name === node.id);
    const text = typeof node.params.text === 'string' ? node.params.text : '';
    return {
      id: node.id,
      type: node.type,
      title: type?.title ?? node.type,
      subtitle: provider?.title ?? (text || null),
      cloud: provider !== undefined && !provider.local,
      position: node.position,
      run: step ? { status: step.status, detail: runDetail(step) } : null,
    };
  });
}

/** The status in a word or, once the step is measured, its time and peak memory. */
export function runDetail(step: Step): string {
  switch (step.status) {
    case 'pending':
      return 'Waiting';
    case 'running':
      return 'Running';
    case 'skipped':
      return 'Skipped';
    case 'failed':
      return 'Failed';
    case 'done': {
      const measured = [
        step.seconds === null ? null : formatSeconds(step.seconds),
        step.peak_memory_mb === null ? null : formatMemory(step.peak_memory_mb),
      ].filter((part) => part !== null);
      return measured.join(' · ') || 'Done';
    }
  }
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
  const pairs = new Map<string, Connection & { loop: boolean }>();
  for (const edge of workflow.edges) {
    const { source, target } = ends(edge);
    const id = `${source}-${target}`;
    pairs.set(id, { id, source, target, loop: edge.max_rounds !== null });
  }
  const all = [...pairs.values()];
  const next = new Map<string, string[]>();
  for (const { source, target, loop } of all) {
    if (!loop) next.set(source, [...(next.get(source) ?? []), target]);
  }
  return all
    .filter(
      ({ source, target, loop }) =>
        loop ||
        source === selected ||
        target === selected ||
        !(next.get(source) ?? []).some((step) => step !== target && reaches(next, step, target)),
    )
    .map(({ id, source, target }) => ({ id, source, target }));
}

function ends(edge: WorkflowEdge): { source: string; target: string } {
  const step = (port: string) => port.split('.')[0] ?? port;
  return { source: step(edge.from), target: step(edge.to) };
}

function reaches(next: Map<string, string[]>, start: string, goal: string): boolean {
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

/** The whole graph in the middle or, when that is too small to read, its start at the left. */
export function fitViewport(
  steps: Pick<CanvasStep, 'position'>[],
  stepHeight: number,
  canvas: { width: number; height: number },
): { x: number; y: number; zoom: number } {
  if (steps.length === 0) return { x: 0, y: 0, zoom: 1 };
  const xs = steps.map((step) => step.position.x);
  const ys = steps.map((step) => step.position.y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const width = Math.max(...xs) + STEP_WIDTH - left;
  const height = Math.max(...ys) + stepHeight - top;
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
