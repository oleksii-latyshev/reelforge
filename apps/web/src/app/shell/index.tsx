import { useAtomSet, useAtomValue } from '@effect/atom-react';
import { useEffect, useState } from 'react';
import { currentJobAtom } from '@/core/current-job';
import { savedIdAtom, startNewVideoAtom } from '@/core/workflow-draft';
import { LeaveQuestion } from '@/features/saved-workflows';
import { VideoScreen } from '@/screens/video';
import { SegmentedControl } from '@/shared/ui/segmented-control';
import { WorkflowView } from '../../workflow-view.js';
import { readAddress, type Tab, writeAddress } from '../address';
import { useLeaveWarning } from '../leave-warning';

const TABS = [
  { value: 'video', label: 'Video' },
  { value: 'workflow', label: 'Workflow' },
] as const;

export function Shell() {
  const [tab, setTab] = useState<Tab>(() => readAddress(window.location.search).tab);
  const view = useAtomValue(currentJobAtom);
  const savedId = useAtomValue(savedIdAtom);
  const startNewVideo = useAtomSet(startNewVideoAtom);
  const job = view.kind === 'job' ? view.job : null;
  const jobId = job?.id ?? null;
  useLeaveWarning();

  useEffect(() => {
    if (view.kind === 'loading') return;
    const address = writeAddress({ job: jobId, workflow: savedId, tab });
    window.history.replaceState(null, '', `${window.location.pathname}${address}`);
  }, [view.kind, jobId, savedId, tab]);

  function startOver(): void {
    startNewVideo({ onLeft: () => setTab('video') });
  }

  return (
    <main className="page" data-tab={tab}>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="large-title">{job ? job.topic : 'New video'}</h1>
        {view.kind !== 'loading' && (
          <SegmentedControl label="View" value={tab} options={TABS} onChange={setTab} />
        )}
      </header>
      {view.kind === 'loading' && (
        <p className="footnote" role="status">
          Loading the job…
        </p>
      )}
      {view.kind !== 'loading' && tab === 'workflow' && (
        <WorkflowView job={job} onNewVideo={startOver} />
      )}
      {view.kind !== 'loading' && tab === 'video' && <VideoScreen onNewVideo={startOver} />}
      <LeaveQuestion />
    </main>
  );
}
