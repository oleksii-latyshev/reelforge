import type { Job } from '@/core/api';
import { describeJob } from '@/core/current-job';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { CardTitle } from '@/shared/ui/card-title';
import { JobProblem } from '../job-problem';
import { StepList } from '../step-list';

type Props = { job: Job; onNewVideo: () => void };

export function ProgressCard({ job, onNewVideo }: Props) {
  const isUnderWay = job.status === 'queued' || job.status === 'running';
  return (
    <Card aria-labelledby="progress-title">
      <CardTitle id="progress-title">Progress</CardTitle>
      <p className="text-callout m-0" role="status">
        {describeJob(job)}
      </p>
      <StepList steps={job.steps} />
      <JobProblem job={job} place="card" onNewVideo={onNewVideo} />
      {isUnderWay && (
        <Button shape="pill" onClick={onNewVideo}>
          New video
        </Button>
      )}
    </Card>
  );
}
