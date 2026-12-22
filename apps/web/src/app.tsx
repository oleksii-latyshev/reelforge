import { useAtomSet, useAtomValue } from '@effect/atom-react';
import { useEffect, useState } from 'react';
import type { Workflow } from './api.js';
import { readAddress, type Tab, writeAddress } from './app/address';
import { createJobAtom, currentJobAtom, newVideoAtom } from './core/current-job';
import { LeaveDialog } from './leave-dialog.js';
import { VideoScreen } from './screens/video';
import { sameFile } from './share.js';
import { SegmentedControl } from './shared/ui/segmented-control';
import { useEdits } from './use-edits.js';
import { useLibrary } from './use-library.js';
import { useWorkflow } from './use-workflow.js';
import { WorkflowView } from './workflow-view.js';

const TABS = [
  { value: 'video', label: 'Video' },
  { value: 'workflow', label: 'Workflow' },
] as const;

export function App() {
  const [tab, setTab] = useState<Tab>(() => readAddress(window.location.search).tab);
  const view = useAtomValue(currentJobAtom);
  const create = useAtomSet(createJobAtom, { mode: 'promiseExit' });
  const startNewVideo = useAtomSet(newVideoAtom);

  const job = view.kind === 'job' ? view.job : null;
  const jobId = job?.id ?? null;
  const [first] = useState(() => readAddress(window.location.search).workflow);
  const source = useWorkflow(jobId, first, view.kind !== 'loading');
  const { savedId, builtIn, error: workflowError } = source;
  const edits = useEdits(source.loaded, job?.topic ?? null);
  const { loaded, topic, problem } = edits;
  const library = useLibrary(source, edits, () => startNewVideo(null));
  // Null while a new video runs the built-in workflow.
  const own = unlessSame(loaded?.workflow ?? null, builtIn);

  // While a job loads, the address already names it.
  useEffect(() => {
    if (view.kind === 'loading') return;
    const address = writeAddress({ job: jobId, workflow: savedId, tab });
    window.history.replaceState(null, '', `${window.location.pathname}${address}`);
  }, [view.kind, jobId, savedId, tab]);

  async function run(): Promise<void> {
    if (problem) return;
    // The built-in workflow is the API's to fill in; any other one is sent.
    const workflow = job ? (loaded?.workflow ?? null) : own;
    await create({ topic: topic.trim(), workflow, onCreated: edits.clear });
  }

  function startOver(): void {
    library.leave(() => {
      setTab('video');
      edits.clear();
      startNewVideo(null);
    });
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
        <WorkflowView
          job={job}
          edits={edits}
          library={library}
          error={workflowError}
          onRun={run}
          onNewVideo={startOver}
        />
      )}
      {view.kind !== 'loading' && tab === 'video' && (
        <VideoScreen
          topic={topic}
          onTopic={edits.setTopic}
          workflowName={own?.name ?? null}
          cloudNote={edits.note}
          problem={problem}
          workflow={own}
          onStarted={edits.clear}
          onNewVideo={startOver}
        />
      )}
      <LeaveDialog workflow={loaded?.workflow ?? null} library={library} />
    </main>
  );
}

function unlessSame(workflow: Workflow | null, builtIn: Workflow | null): Workflow | null {
  return workflow && builtIn && !sameFile(workflow, builtIn) ? workflow : null;
}
