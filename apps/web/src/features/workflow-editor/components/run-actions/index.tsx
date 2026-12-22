import { useAtomSet, useAtomValue } from '@effect/atom-react';
import { isFinal, type Job } from '@/core/api';
import { createJobAtom } from '@/core/current-job';
import { changedAtom, discardAtom, problemAtom } from '@/core/workflow-draft';
import { Button } from '@/shared/ui/button';
import { runAtom } from '../../model/run';

type Props = { canvas: string; job: Job | null };

function runLabel(job: Job | null, isChanged: boolean, isStarting: boolean): string {
  if (isStarting) return 'Starting…';
  return job && !isChanged ? 'Run again' : 'Run';
}

export function RunActions({ canvas, job }: Props) {
  const isChanged = useAtomValue(changedAtom);
  const problem = useAtomValue(problemAtom);
  const isStarting = useAtomValue(createJobAtom).waiting;
  const run = useAtomSet(runAtom);
  const discard = useAtomSet(discardAtom);
  const isRunning = job !== null && !isFinal(job.status);
  const isLeftToRetry = !isChanged && !problem && job?.status === 'failed';
  if (isRunning || isLeftToRetry) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 self-end">
      <Button
        tone="primary"
        shape="pill"
        size="lg"
        aria-disabled={isStarting}
        onClick={() => run({ canvas, opener: document.activeElement })}
      >
        {runLabel(job, isChanged, isStarting)}
      </Button>
      {isChanged && (
        <Button shape="pill" onClick={() => discard(null)}>
          Discard changes
        </Button>
      )}
    </div>
  );
}
