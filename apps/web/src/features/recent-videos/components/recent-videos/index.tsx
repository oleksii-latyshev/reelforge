import { useAtomSet, useAtomValue } from '@effect/atom-react';
import { Option } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import type { ReactNode } from 'react';
import { apiErrorMessage, type JobStatus, type JobSummary } from '@/core/api';
import { openJobAtom } from '@/core/current-job';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { CardTitle } from '@/shared/ui/card-title';
import { ErrorText } from '@/shared/ui/error-text';
import { recentVideosAtom } from '../../model/atoms';

const STATUS_WORDS: Record<JobStatus, string> = {
  queued: 'Queued',
  running: 'Running',
  waiting: 'Needs your review',
  done: 'Done',
  failed: 'Failed',
};

export function RecentVideos() {
  const result = useAtomValue(recentVideosAtom);
  const jobs = Option.getOrNull(AsyncResult.value(result));
  if (jobs) return jobs.length === 0 ? null : <VideoList jobs={jobs} />;
  const failure = Option.getOrNull(AsyncResult.error(result));
  if (!failure) return null;
  return (
    <VideoCard>
      <ErrorText>{apiErrorMessage(failure)}</ErrorText>
    </VideoCard>
  );
}

function VideoCard({ children }: { children: ReactNode }) {
  return (
    <Card aria-labelledby="videos-title">
      <CardTitle id="videos-title">Videos</CardTitle>
      {children}
    </Card>
  );
}

function VideoList({ jobs }: { jobs: readonly JobSummary[] }) {
  const open = useAtomSet(openJobAtom);
  return (
    <VideoCard>
      <ul className="m-0 grid list-none gap-2 p-0">
        {jobs.map((job) => (
          <li key={job.id} className="grid">
            <Button
              size="md"
              className="flex items-center justify-between gap-3 py-2 text-start"
              onClick={() => open(job.id)}
            >
              <span className="text-label min-w-0 wrap-anywhere">{job.topic}</span>
              <span className="text-footnote text-secondary shrink-0">
                {STATUS_WORDS[job.status]}
              </span>
            </Button>
          </li>
        ))}
      </ul>
    </VideoCard>
  );
}
