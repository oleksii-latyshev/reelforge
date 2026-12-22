import { useAtomValue } from '@effect/atom-react';
import { isFinal } from '@/core/api';
import { currentJobAtom } from '@/core/current-job';
import { changedAtom, draftErrorMessage, sourceErrorAtom } from '@/core/workflow-draft';
import { JobProblem } from '@/features/job-progress';
import { WorkflowNameLine } from '@/features/saved-workflows';
import { WorkflowEditor } from '@/features/workflow-editor';
import { SharingSection } from '@/features/workflow-sharing';
import { ErrorText } from '@/shared/ui/error-text';
import { WorkflowStatus } from './components/workflow-status';

export function WorkflowScreen({ onNewVideo }: { onNewVideo: () => void }) {
  const current = useAtomValue(currentJobAtom);
  const failure = useAtomValue(sourceErrorAtom);
  const isChanged = useAtomValue(changedAtom);
  const job = current.kind === 'job' ? current.job : null;
  const isRunning = job !== null && !isFinal(job.status);

  return (
    <section
      className="compact:grid-cols-1 grid-workflow grid min-w-0 gap-4"
      aria-labelledby="workflow-title"
    >
      <div className="grid gap-1">
        <WorkflowNameLine
          locked={isRunning}
          sharing={(close) => <SharingSection locked={isRunning} onImported={close} />}
        />
        <WorkflowStatus job={job} />
        <JobProblem job={isChanged ? null : job} place="canvas" onNewVideo={onNewVideo} />
      </div>
      {failure && <ErrorText role="alert">{draftErrorMessage(failure)}</ErrorText>}
      <WorkflowEditor job={job} />
    </section>
  );
}
