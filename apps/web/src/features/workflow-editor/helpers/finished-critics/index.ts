import type { Step } from '@/core/api';
import type { Workflow } from '@/core/workflow-draft';

export type Judged = 'script' | 'looped-script' | 'frames';

export type FinishedCritic = {
  readonly jobId: string;
  readonly nodeId: string;
  readonly seconds: number | null;
  readonly judged: Judged;
};

export function loopEdgeOf(workflow: Workflow, critic: string) {
  return workflow.edges.find((edge) => edge.max_rounds !== null && edge.from === `${critic}.notes`);
}

export function finishedCritics(
  jobId: string,
  workflow: Workflow,
  steps: readonly Step[],
): FinishedCritic[] {
  return workflow.nodes
    .filter(({ type }) => type === 'agent' || type === 'frame-critic')
    .flatMap(({ id, type }) => {
      const step = steps.find(({ name }) => name === id);
      if (step?.status !== 'done') return [];
      return [{ jobId, nodeId: id, seconds: step.seconds, judged: judgedBy(workflow, id, type) }];
    });
}

function judgedBy(workflow: Workflow, id: string, type: string): Judged {
  if (type === 'frame-critic') return 'frames';
  return loopEdgeOf(workflow, id) ? 'looped-script' : 'script';
}
