import { useEffect, useState } from 'react';
import { readAddress, type Tab, writeAddress } from './address.js';
import {
  approveScript,
  createJob,
  followJob,
  getJob,
  isFinal,
  type Job,
  regenerateScene,
  retryJob,
  STREAM_LOST,
  type Workflow,
} from './api.js';
import { applyEvent } from './job-state.js';
import { JobView } from './job-view.js';
import { LeaveDialog } from './leave-dialog.js';
import { messageOf } from './message-of.js';
import { sameFile } from './share.js';
import { TabSwitch } from './tab-switch.js';
import { TopicForm } from './topic-form.js';
import { useEdits } from './use-edits.js';
import { useLibrary } from './use-library.js';
import { useWorkflow } from './use-workflow.js';
import { WorkflowView } from './workflow-view.js';

type View =
  | { kind: 'form'; error: string | null }
  | { kind: 'loading' }
  | { kind: 'job'; job: Job; notice: string | null };

export function App() {
  const [tab, setTab] = useState<Tab>(() => readAddress(window.location.search).tab);
  const [view, setView] = useState<View>(() =>
    readAddress(window.location.search).job ? { kind: 'loading' } : { kind: 'form', error: null },
  );

  useEffect(() => {
    const { job: id } = readAddress(window.location.search);
    if (!id) return;
    void getJob(id).then(
      (job) => setView({ kind: 'job', job, notice: null }),
      (error: unknown) => {
        setView({ kind: 'form', error: messageOf(error) });
      },
    );
  }, []);

  const job = view.kind === 'job' ? view.job : null;
  const jobId = job?.id ?? null;
  const [first] = useState(() => readAddress(window.location.search).workflow);
  const source = useWorkflow(jobId, first, view.kind !== 'loading');
  const { savedId, builtIn, error: workflowError } = source;
  const edits = useEdits(source.loaded, job?.topic ?? null);
  const { loaded, topic, problem } = edits;
  const library = useLibrary(source, edits, () => setView({ kind: 'form', error: null }));
  // Null while a new video runs the built-in workflow.
  const own = unlessSame(loaded?.workflow ?? null, builtIn);
  const following = view.kind === 'job' && !isFinal(view.job.status);

  // While a job loads, the address already names it.
  useEffect(() => {
    if (view.kind === 'loading') return;
    const address = writeAddress({ job: jobId, workflow: savedId, tab });
    window.history.replaceState(null, '', `${window.location.pathname}${address}`);
  }, [view.kind, jobId, savedId, tab]);

  useEffect(() => {
    if (!jobId || !following) return;
    return followJob(
      jobId,
      (event) =>
        setView((current) =>
          current.kind === 'job' && current.job.id === jobId
            ? { ...current, job: applyEvent(current.job, event), notice: null }
            : current,
        ),
      () =>
        setView((current) =>
          current.kind === 'job' ? { ...current, notice: STREAM_LOST } : current,
        ),
    );
  }, [jobId, following]);

  async function start(newTopic: string): Promise<void> {
    if (problem) return;
    // The built-in workflow is the API's to fill in; any other one is sent.
    const sent = job ? (loaded?.workflow ?? null) : own;
    try {
      const created = await createJob(newTopic, sent);
      edits.clear();
      setView({ kind: 'job', job: created, notice: null });
    } catch (error) {
      const problem = messageOf(error);
      setView(job ? { kind: 'job', job, notice: problem } : { kind: 'form', error: problem });
    }
  }

  /** Retries a failed job or approves a waiting one's script; the job goes on either way. */
  async function resume(job: Job, call: (id: string) => Promise<Job>): Promise<void> {
    try {
      setView({ kind: 'job', job: await call(job.id), notice: null });
    } catch (error) {
      setView({ kind: 'job', job, notice: messageOf(error) });
    }
  }

  async function regenerate(job: Job, number: number, imagePrompt: string): Promise<void> {
    try {
      setView({
        kind: 'job',
        job: await regenerateScene(job.id, number, imagePrompt),
        notice: null,
      });
    } catch (error) {
      setView({ kind: 'job', job, notice: messageOf(error) });
    }
  }

  function startOver(): void {
    library.leave(() => {
      setTab('video');
      edits.clear();
      setView({ kind: 'form', error: null });
    });
  }

  return (
    <main className="page" data-tab={tab}>
      <header className="page-header">
        <h1 className="large-title">{view.kind === 'job' ? view.job.topic : 'New video'}</h1>
        {view.kind !== 'loading' && <TabSwitch tab={tab} onChange={setTab} />}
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
          notice={view.kind === 'job' ? view.notice : view.error}
          onRun={() => start(topic.trim())}
          onRetry={() => job && void resume(job, retryJob)}
          onApprove={() => job && void resume(job, approveScript)}
          onNewVideo={startOver}
        />
      )}
      {view.kind === 'form' && tab === 'video' && (
        <TopicForm
          topic={topic}
          onTopic={edits.setTopic}
          workflowName={own?.name ?? null}
          cloudNote={edits.note}
          error={
            problem
              ? `The workflow cannot run yet: ${problem} Open Workflow to fix it.`
              : view.error
          }
          onSubmit={start}
        />
      )}
      {view.kind === 'job' && tab === 'video' && (
        <JobView
          job={view.job}
          notice={view.notice}
          onRetry={() => void resume(view.job, retryJob)}
          onApprove={() => void resume(view.job, approveScript)}
          onRegenerate={(number, prompt) => regenerate(view.job, number, prompt)}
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
