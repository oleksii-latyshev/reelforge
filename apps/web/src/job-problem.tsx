import type { Job } from './api.js';
import { failedStep } from './job-state.js';

type Props = {
  job: Job | null;
  notice: string | null;
  onRetry: () => void;
  onNewVideo: () => void;
};

/** What went wrong with the page or the job, and the way forward. */
export function JobProblem({ job, notice, onRetry, onNewVideo }: Props) {
  return (
    <>
      {notice && (
        <p className="callout-error" role="alert">
          {notice}
        </p>
      )}
      {job?.status === 'failed' && (
        <div className="failure">
          <p className="callout-error" role="alert">
            {failedStep(job)?.error ??
              'The job stopped without an error message. Press Retry to resume; the API log has the details.'}
          </p>
          <div className="actions">
            <button className="button-primary" type="button" onClick={onRetry}>
              Retry
            </button>
            <button className="button-secondary" type="button" onClick={onNewVideo}>
              New video
            </button>
          </div>
        </div>
      )}
    </>
  );
}
