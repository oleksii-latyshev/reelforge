import { useEffect, useState } from 'react';
import { readAddress, type Tab, writeAddress } from './address.js';
import {
  createJob,
  followJob,
  getJob,
  isFinal,
  type Job,
  regenerateScene,
  retryJob,
  STREAM_LOST,
} from './api.js';
import { applyEvent } from './job-state.js';
import { JobView } from './job-view.js';
import { messageOf } from './message-of.js';
import { TabSwitch } from './tab-switch.js';
import { TopicForm } from './topic-form.js';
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

  const jobId = view.kind === 'job' ? view.job.id : null;
  const following = view.kind === 'job' && !isFinal(view.job.status);

  // While a job loads, the address already names it.
  useEffect(() => {
    if (view.kind === 'loading') return;
    const address = writeAddress({ job: jobId, tab });
    window.history.replaceState(null, '', `${window.location.pathname}${address}`);
  }, [view.kind, jobId, tab]);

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

  async function start(topic: string): Promise<void> {
    try {
      const job = await createJob(topic);
      setView({ kind: 'job', job, notice: null });
    } catch (error) {
      setView({ kind: 'form', error: messageOf(error) });
    }
  }

  async function retry(job: Job): Promise<void> {
    try {
      setView({ kind: 'job', job: await retryJob(job.id), notice: null });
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
    setTab('video');
    setView({ kind: 'form', error: null });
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
          job={view.kind === 'job' ? view.job : null}
          notice={view.kind === 'job' ? view.notice : view.error}
          onRetry={() => view.kind === 'job' && void retry(view.job)}
          onNewVideo={startOver}
        />
      )}
      {view.kind === 'form' && tab === 'video' && <TopicForm error={view.error} onSubmit={start} />}
      {view.kind === 'job' && tab === 'video' && (
        <JobView
          job={view.job}
          notice={view.notice}
          onRetry={() => void retry(view.job)}
          onRegenerate={(number, prompt) => regenerate(view.job, number, prompt)}
          onNewVideo={startOver}
        />
      )}
    </main>
  );
}
