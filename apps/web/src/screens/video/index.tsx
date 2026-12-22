import { useAtomValue } from '@effect/atom-react';
import type { Draft } from '@/core/api';
import { currentJobAtom } from '@/core/current-job';
import { JobResult, ProgressCard } from '@/features/job-progress';
import { TopicForm } from '@/features/new-video';
import { SceneGrid } from '@/features/scene-regeneration';

type Props = {
  topic: string;
  onTopic: (topic: string) => void;
  workflowName: string | null;
  cloudNote: string | null;
  problem: string | null;
  workflow: Draft | null;
  onStarted: () => void;
  onNewVideo: () => void;
};

export function VideoScreen({ onNewVideo, ...form }: Props) {
  const current = useAtomValue(currentJobAtom);
  switch (current.kind) {
    case 'loading':
      return null;
    case 'form':
      return <TopicForm {...form} />;
    case 'job':
      return (
        <>
          <ProgressCard job={current.job} onNewVideo={onNewVideo} />
          {current.job.scenes.length > 0 && <SceneGrid job={current.job} />}
          <JobResult job={current.job} onNewVideo={onNewVideo} />
        </>
      );
  }
}
