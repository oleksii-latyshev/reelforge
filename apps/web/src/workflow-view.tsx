import { isFinal, type Job } from './api.js';
import { checkNotes } from './check-notes.js';
import { JobProblem } from './job-problem.js';
import { describeJob } from './job-state.js';
import type { WorkflowState } from './use-edits.js';
import type { Library } from './use-library.js';
import { WorkflowEditor } from './workflow-editor.js';
import { makesVideo } from './workflow-graph.js';
import { WorkflowName } from './workflow-name.js';

export type ViewProps = {
  /** The job to follow, or null to show the workflow a new video runs. */
  job: Job | null;
  edits: WorkflowState;
  library: Library;
  error: string | null;
  notice: string | null;
  onRun: () => Promise<void>;
  onRetry: () => void;
  onApprove: () => void;
  onNewVideo: () => void;
};

export function WorkflowView(props: ViewProps) {
  const { job, edits, library, error, notice } = props;
  const { loaded, changed, note, problem, check } = edits;
  const video = !loaded || makesVideo(loaded.workflow, loaded.types);
  const running = job !== null && !isFinal(job.status);
  const notes =
    loaded && check && !running ? checkNotes(check, loaded.workflow, loaded.types) : null;
  const problemJob = changed ? null : job;

  return (
    <section className="workflow" aria-labelledby="workflow-title">
      <div className="workflow-header">
        <WorkflowName workflow={loaded?.workflow ?? null} library={library} locked={running} />
        <p className="callout" role="status">
          {problem
            ? `It cannot run yet: ${problem}`
            : describeView(job, changed, video, library.builtIn)}
        </p>
        {note && <p className="footnote">{note}</p>}
        {notes?.memory && (
          <p className="footnote" data-warning={notes.overLimit}>
            {notes.memory}
          </p>
        )}
        {notes?.unused && <p className="footnote">{notes.unused}</p>}
        <JobProblem
          job={problemJob}
          notice={notice}
          onRetry={props.onRetry}
          onApprove={props.onApprove}
          onNewVideo={props.onNewVideo}
          scenesBelow={false}
        />
      </div>
      {error && (
        <p className="callout-error" role="alert">
          {error}
        </p>
      )}
      {loaded && <WorkflowEditor key={job?.id ?? 'new'} {...props} loaded={loaded} />}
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
