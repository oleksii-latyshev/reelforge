import type { Step } from '@/core/api';
import type { Workflow } from '@/core/workflow-draft';

export type FinishedCritic = {
  readonly jobId: string;
  readonly nodeId: string;
  readonly seconds: number | null;
  readonly isLooped: boolean;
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
    .filter(({ type }) => type === 'agent')
    .flatMap(({ id }) => {
      const step = steps.find(({ name }) => name === id);
      if (step?.status !== 'done') return [];
      const isLooped = loopEdgeOf(workflow, id) !== undefined;
      return [{ jobId, nodeId: id, seconds: step.seconds, isLooped }];
    });
}
