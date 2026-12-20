import { useEffect, useState } from 'react';
import { getNodeTypes, getWorkflow, type Job, type NodeType, type Workflow } from './api.js';
import { JobProblem } from './job-problem.js';
import { describeJob } from './job-state.js';
import { messageOf } from './message-of.js';
import { WorkflowCanvas } from './workflow-canvas.js';

type Props = {
  /** The job to follow, or null to show the workflow a new video runs. */
  job: Job | null;
  notice: string | null;
  onRetry: () => void;
  onNewVideo: () => void;
};

type Loaded = { workflow: Workflow; types: NodeType[] };

export function WorkflowView({ job, notice, onRetry, onNewVideo }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const jobId = job?.id ?? null;

  useEffect(() => {
    let current = true;
    setLoaded(null);
    setError(null);
    void Promise.all([getWorkflow(jobId), getNodeTypes()]).then(
      ([workflow, types]) => {
        if (current) setLoaded({ workflow, types });
      },
      (reason: unknown) => {
        if (current) setError(messageOf(reason));
      },
    );
    return () => {
      current = false;
    };
  }, [jobId]);

  return (
    <section className="workflow" aria-labelledby="workflow-title">
      <div className="workflow-header">
        <h2 id="workflow-title" className="title">
          {loaded?.workflow.name ?? 'Workflow'}
        </h2>
        <p className="callout" role="status">
          {job ? describeJob(job) : 'The steps every new video runs, left to right.'}
        </p>
        <JobProblem job={job} notice={notice} onRetry={onRetry} onNewVideo={onNewVideo} />
      </div>
      {error && (
        <p className="callout-error" role="alert">
          {error}
        </p>
      )}
      {!error && (
        <div className="canvas">
          {loaded && (
            <WorkflowCanvas
              workflow={loaded.workflow}
              types={loaded.types}
              steps={job?.steps ?? []}
            />
          )}
        </div>
      )}
    </section>
  );
}
