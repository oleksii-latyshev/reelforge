import type { Step, StepStatus } from '@/core/api';
import { sceneText } from '@/core/current-job';
import { type NodeType, stepName, stepOf, type Workflow } from '@/core/workflow-draft';
import { formatMemory, formatSeconds } from '@/shared/helpers/format';
import type { Critique } from '../../services/critique-schemas';

export type CanvasStep = {
  id: string;
  type: string;
  title: string;
  subtitle: string | null;
  cloud: boolean;
  position: { x: number; y: number };
  run: { status: StepStatus; detail: string } | null;
};

export function canvasSteps(
  workflow: Workflow,
  types: readonly NodeType[],
  steps: readonly Step[],
  critiques: Readonly<Record<string, Critique>> = {},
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

function doneDetail(step: Step, critique: Critique | undefined): string {
  const time = step.seconds === null ? null : formatSeconds(step.seconds);
  if (critique) return joined([scoreOf(critique), time]);
  const memory = step.peak_memory_mb === null ? null : formatMemory(step.peak_memory_mb);
  return joined([time, memory]) || 'Done';
}

function scoreOf(critique: Critique): string {
  if (!('frames' in critique)) return `${critique.score} of 10`;
  const passed = critique.frames.filter((frame) => frame.passed).length;
  return `${passed} of ${critique.frames.length} pass`;
}

function joined(parts: readonly (string | null)[]): string {
  return parts.filter((part) => part !== null).join(' · ');
}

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
    case 'done':
      return doneDetail(step, critique);
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function stepLabel({ title, subtitle, cloud, run }: CanvasStep): string {
  const status = run?.status === 'done' && run.detail !== 'Done' ? `Done, ${run.detail}` : null;
  return [title, subtitle, cloud ? 'cloud' : null, status ?? run?.detail]
    .filter((part) => part)
    .join(', ');
}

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
