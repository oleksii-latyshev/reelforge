import type { Job } from './api.js';
import { failedStep } from './job-state.js';

type Props = {
  job: Job | null;
  notice: string | null;
  onRetry: () => void;
  onApprove: () => void;
  onNewVideo: () => void;
  /** Where the scenes are: below on the Video view, a tab away on the Workflow view. */
  scenesBelow: boolean;
};

/** What went wrong with the page or the job, and the way forward. */
export function JobProblem(props: Props) {
  const { job, notice, onRetry, onApprove, onNewVideo, scenesBelow } = props;
  return (
    <>
      {notice && (
        <p className="callout-error" role="alert">
          {notice}
        </p>
      )}
      {job?.status === 'waiting' && (
        <div className="failure">
          <p className="callout">
            Read the scenes {scenesBelow ? 'below' : 'in the Video view'}. Approve the script to go
            on with it, or start a new video.
          </p>
          <div className="actions">
            <button className="button-primary" type="button" onClick={onApprove}>
              Approve script
            </button>
            <button className="button-secondary" type="button" onClick={onNewVideo}>
              New video
            </button>
          </div>
        </div>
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
