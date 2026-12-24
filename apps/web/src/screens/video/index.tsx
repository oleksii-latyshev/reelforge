import { useAtomSet, useAtomValue } from '@effect/atom-react';
import { currentJobAtom } from '@/core/current-job';
import {
  clearEditsAtom,
  cloudNoteAtom,
  newVideoWorkflowAtom,
  problemAtom,
  setTopicAtom,
  topicAtom,
} from '@/core/workflow-draft';
import { JobResult, ProgressCard } from '@/features/job-progress';
import { NewVideoCard } from '@/features/new-video';
import { RecentVideos } from '@/features/recent-videos';
import { SceneGrid } from '@/features/scene-regeneration';

type Props = { onNewVideo: () => void };

export function VideoScreen({ onNewVideo }: Props) {
  const current = useAtomValue(currentJobAtom);
  switch (current.kind) {
    case 'loading':
      return null;
    case 'form':
      return (
        <>
          <NewVideo />
          <RecentVideos />
        </>
      );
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

function NewVideo() {
  const workflow = useAtomValue(newVideoWorkflowAtom);
  const setTopic = useAtomSet(setTopicAtom);
  const clear = useAtomSet(clearEditsAtom);
  const topic = useAtomValue(topicAtom);
  const cloudNote = useAtomValue(cloudNoteAtom);
  const problem = useAtomValue(problemAtom);
  return (
    <NewVideoCard
      topic={topic}
      onTopic={setTopic}
      workflowName={workflow?.name ?? null}
      cloudNote={cloudNote}
      problem={problem}
      workflow={workflow}
      onStarted={() => clear(null)}
    />
  );
}
