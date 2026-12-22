import { useAtom, useAtomValue } from '@effect/atom-react';
import type { Job } from '@/core/api';
import { approveScriptAtom, failedStep, noticeAtom, retryJobAtom } from '@/core/current-job';
import { Button } from '@/shared/ui/button';
import { ErrorText } from '@/shared/ui/error-text';
import { jobProblem } from './styles';

type Props = {
  job: Job | null;
  place: 'card' | 'canvas';
  onNewVideo: () => void;
};

export function JobProblem({ job, place, onNewVideo }: Props) {
  const notice = useAtomValue(noticeAtom);
  return (
    <>
      {notice && <ErrorText role="alert">{notice}</ErrorText>}
      {job?.status === 'waiting' && (
        <WaitingReview jobId={job.id} place={place} onNewVideo={onNewVideo} />
      )}
      {job?.status === 'failed' && <FailedJob job={job} place={place} onNewVideo={onNewVideo} />}
    </>
  );
}

type BlockProps = { place: Props['place']; onNewVideo: () => void };

function WaitingReview({ jobId, place, onNewVideo }: BlockProps & { jobId: string }) {
  const [approval, approve] = useAtom(approveScriptAtom);
  const styles = jobProblem({ place });
  return (
    <div className={styles.block()}>
      <p className={styles.hint()}>
        Read the scenes {place === 'card' ? 'below' : 'in the Video view'}. Approve the script to go
        on with it, or start a new video.
      </p>
      <Actions
        label="Approve script"
        onAction={() => approval.waiting || approve(jobId)}
        onNewVideo={onNewVideo}
      />
    </div>
  );
}

function FailedJob({ job, place, onNewVideo }: BlockProps & { job: Job }) {
  const [retrial, retry] = useAtom(retryJobAtom);
  return (
    <div className={jobProblem({ place }).block()}>
      <ErrorText role="alert">
        {failedStep(job)?.error ??
          'The job stopped without an error message. Press Retry to resume; the API log has the details.'}
      </ErrorText>
      <Actions
        label="Retry"
        onAction={() => retrial.waiting || retry(job.id)}
        onNewVideo={onNewVideo}
      />
    </div>
  );
}

type ActionsProps = { label: string; onAction: () => void; onNewVideo: () => void };

function Actions({ label, onAction, onNewVideo }: ActionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button tone="primary" shape="pill" size="lg" onClick={onAction}>
        {label}
      </Button>
      <Button shape="pill" onClick={onNewVideo}>
        New video
      </Button>
    </div>
  );
}
