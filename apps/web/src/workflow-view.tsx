import { useAtomValue } from '@effect/atom-react';
import { isFinal, type Job } from '@/core/api';
import { describeJob } from '@/core/current-job';
import {
  checkNotes,
  draftErrorMessage,
  keptAsBuiltInAtom,
  makesVideo,
  sourceErrorAtom,
} from '@/core/workflow-draft';
import { JobProblem } from '@/features/job-progress';
import { WorkflowNameLine } from '@/features/saved-workflows';
import { SharingSection } from '@/features/workflow-sharing';
import { useDraft } from './use-draft.js';
import { WorkflowEditor } from './workflow-editor.js';

export type ViewProps = {
  /** The job to follow, or null to show the workflow a new video runs. */
  job: Job | null;
  onNewVideo: () => void;
};

export function WorkflowView(props: ViewProps) {
  const { job } = props;
  const edits = useDraft(job);
  const builtIn = useAtomValue(keptAsBuiltInAtom);
  const failure = useAtomValue(sourceErrorAtom);
  const error = failure && draftErrorMessage(failure);
  const { loaded, changed, note, problem, check } = edits;
  const video = !loaded || makesVideo(loaded.workflow, loaded.types);
  const running = job !== null && !isFinal(job.status);
  const notes =
    loaded && check && !running ? checkNotes(check, loaded.workflow, loaded.types) : null;
  const problemJob = changed ? null : job;

  return (
    <section className="workflow" aria-labelledby="workflow-title">
      <div className="workflow-header">
        <WorkflowNameLine
          locked={running}
          sharing={(close) => <SharingSection locked={running} onImported={close} />}
        />
        <p className="callout" role="status">
          {problem ? `It cannot run yet: ${problem}` : describeView(job, changed, video, builtIn)}
        </p>
        {note && <p className="footnote">{note}</p>}
        {notes?.memory && (
          <p className="footnote" data-warning={notes.overLimit}>
            {notes.memory}
          </p>
        )}
        {notes?.unused && <p className="footnote">{notes.unused}</p>}
        <JobProblem job={problemJob} place="canvas" onNewVideo={props.onNewVideo} />
      </div>
      {error && (
        <p className="callout-error" role="alert">
          {error}
        </p>
      )}
      {loaded && <WorkflowEditor key={job?.id ?? 'new'} job={job} edits={edits} loaded={loaded} />}
      {!loaded && !error && <div className="canvas" />}
    </section>
  );
}

function describeView(job: Job | null, changed: boolean, video: boolean, builtIn: boolean): string {
  if (job && !changed) return describeJob(job);
  if (!video) return 'This workflow makes no video: no step assembles one. It can still run.';
  if (changed) return 'Changed. Press Run to make a new video with it.';
  if (!builtIn) return 'Press Run to make a new video with it.';
  return 'The steps every new video runs. Select one to change it.';
}
