import { useEffect, useState } from 'react';
import type { Job, Step } from '@/core/api';
import type { Workflow } from '@/core/workflow-draft';
import { type Critique, getCritique } from './critique.js';

/** The steps of the job on screen and what its critics answered; none for a changed workflow. */
export function useJobSteps(
  job: Job | null,
  workflow: Workflow,
): { steps: readonly Step[]; critiques: Record<string, Critique> } {
  const steps = job?.steps ?? [];
  return { steps, critiques: useCritiques(job?.id ?? null, workflow, steps) };
}

/**
 * The answers of the job's finished critics, by step id. A critic that runs again is read again,
 * since its time changes; one that cannot be read shows no score.
 */
function useCritiques(
  jobId: string | null,
  workflow: Workflow,
  steps: readonly Step[],
): Record<string, Critique> {
  const [critiques, setCritiques] = useState<Record<string, Critique>>({});
  const done = workflow.nodes
    .filter(({ type }) => type === 'agent')
    .flatMap(({ id }) => {
      const step = steps.find(({ name }) => name === id);
      const looped = workflow.edges.some(
        (edge) => edge.max_rounds !== null && edge.from === `${id}.notes`,
      );
      return step?.status === 'done' ? [`${id}@${step.seconds}@${looped}`] : [];
    });
  const key = jobId === null ? '' : done.join(' ');

  useEffect(() => {
    setCritiques({});
    if (jobId === null || !key) return;
    let current = true;
    for (const [id = '', , looped] of key.split(' ').map((entry) => entry.split('@'))) {
      getCritique(jobId, id, looped === 'true').then(
        (critique) => {
          if (current) setCritiques((before) => ({ ...before, [id]: critique }));
        },
        () => {},
      );
    }
    return () => {
      current = false;
    };
  }, [jobId, key]);

  return critiques;
}
