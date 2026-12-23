import type { Job, JobStatus } from '@/core/api';
import { describeJob } from '@/core/current-job';

type View = {
  readonly job: Job | null;
  readonly isChanged: boolean;
  readonly isVideo: boolean;
  readonly isBuiltIn: boolean;
};

const WAY_BACK: Partial<Record<JobStatus, string>> = {
  failed: ', or Discard changes to retry this one',
  waiting: ', or Discard changes to approve the script of this one',
};

export function describeView({ job, isChanged, isVideo, isBuiltIn }: View): string {
  if (job && !isChanged) return describeJob(job);
  if (!isVideo) return 'This workflow makes no video: no step assembles one. It can still run.';
  if (isChanged) {
    const wayBack = job ? (WAY_BACK[job.status] ?? '') : '';
    return `Changed. Press Run to make a new video with it${wayBack}.`;
  }
  if (!isBuiltIn) return 'Press Run to make a new video with it.';
  return 'The steps every new video runs. Select one to change it.';
}
