import { useEffect, useState } from 'react';
import {
  ApiError,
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
import { TopicForm } from './topic-form.js';

type View =
  | { kind: 'form'; error: string | null }
  | { kind: 'loading' }
  | { kind: 'job'; job: Job; notice: string | null };

// The job id lives in the address (?job=…), so a reload follows the same job.
function jobIdFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('job');
}

function showJobInUrl(id: string | null): void {
  window.history.replaceState(
    null,
    '',
    id ? `?job=${encodeURIComponent(id)}` : window.location.pathname,
  );
}

function messageOf(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : 'Something went wrong in the page. Reload it and try again.';
}

export function App() {
  const [view, setView] = useState<View>(() =>
    jobIdFromUrl() ? { kind: 'loading' } : { kind: 'form', error: null },
  );

  useEffect(() => {
    const id = jobIdFromUrl();
    if (!id) return;
    void getJob(id).then(
      (job) => setView({ kind: 'job', job, notice: null }),
      (error: unknown) => {
        showJobInUrl(null);
        setView({ kind: 'form', error: messageOf(error) });
      },
    );
  }, []);

  const jobId = view.kind === 'job' ? view.job.id : null;
  const following = view.kind === 'job' && !isFinal(view.job.status);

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
      showJobInUrl(job.id);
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
    showJobInUrl(null);
    setView({ kind: 'form', error: null });
  }

  return (
    <main className="page">
      <h1 className="large-title">{view.kind === 'job' ? view.job.topic : 'New video'}</h1>
      {view.kind === 'form' && <TopicForm error={view.error} onSubmit={start} />}
      {view.kind === 'loading' && (
        <p className="footnote" role="status">
          Loading the job…
        </p>
      )}
      {view.kind === 'job' && (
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
