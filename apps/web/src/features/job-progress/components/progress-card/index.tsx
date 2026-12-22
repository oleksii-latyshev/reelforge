import type { Job } from '@/core/api';
import { describeJob } from '@/core/current-job';
import { Card } from '@/shared/ui/card';
import { CardTitle } from '@/shared/ui/card-title';
import { JobProblem } from '../job-problem';
import { StepList } from '../step-list';

type Props = { job: Job; onNewVideo: () => void };

export function ProgressCard({ job, onNewVideo }: Props) {
  return (
    <Card aria-labelledby="progress-title">
      <CardTitle id="progress-title">Progress</CardTitle>
      <p className="text-callout m-0" role="status">
        {describeJob(job)}
      </p>
      <StepList steps={job.steps} />
      <JobProblem job={job} place="card" onNewVideo={onNewVideo} />
    </Card>
  );
}
