import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  API_UNREACHABLE,
  ApiError,
  createJob,
  fileUrl,
  followJob,
  getJob,
  type Job,
  type JobEvent,
  retryJob,
  type Step,
} from './api.js';

const step: Step = {
  name: 'keyframes',
  status: 'running',
  scenes_done: 2,
  scenes_total: 7,
  seconds: null,
  peak_memory_mb: null,
  error: null,
};
const job: Job = { id: 'abc', topic: 'Tides', status: 'queued', steps: [step], video: null };

class FakeEventSource extends EventTarget {
  static readonly CLOSED = 2;
  static last: FakeEventSource | null = null;
  readyState = 1;

  constructor(readonly url: string) {
    super();
    FakeEventSource.last = this;
  }

  close(): void {
    this.readyState = FakeEventSource.CLOSED;
  }

  emit(type: string, data: unknown): void {
    this.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data) }));
  }
}

function stubFetch(response: Response | Error) {
  const fetch = vi.fn(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function follow() {
  vi.stubGlobal('EventSource', FakeEventSource);
  const events: JobEvent[] = [];
  const onLost = vi.fn();
  const stop = followJob('abc', (event) => events.push(event), onLost);
  const source = FakeEventSource.last;
  if (!source) throw new Error('followJob opened no EventSource');
  return { events, onLost, stop, source };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('requests', () => {
  it('creates a job by posting the topic as JSON', async () => {
    const fetch = stubFetch(Response.json(job, { status: 201 }));
    await expect(createJob('Tides')).resolves.toEqual(job);
    expect(fetch).toHaveBeenCalledWith('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic: 'Tides' }),
    });
  });

  it('gets and retries a job by its id', async () => {
    const fetch = stubFetch(Response.json(job));
    await getJob('a b');
    expect(fetch).toHaveBeenLastCalledWith('/api/jobs/a%20b', undefined);
    stubFetch(Response.json(job, { status: 202 }));
    await retryJob('abc');
    expect(vi.mocked(globalThis.fetch)).toHaveBeenLastCalledWith('/api/jobs/abc/retry', {
      method: 'POST',
    });
  });

  it('shows the detail the API sends with an error', async () => {
    stubFetch(
      Response.json(
        { detail: 'Ollama is not running. Start it and press Retry.' },
        { status: 503 },
      ),
    );
    await expect(getJob('abc')).rejects.toThrow(
      new ApiError('Ollama is not running. Start it and press Retry.'),
    );
  });

  it('says the API is not running when the request cannot reach it', async () => {
    stubFetch(new TypeError('fetch failed'));
    await expect(createJob('Tides')).rejects.toThrow(new ApiError(API_UNREACHABLE));
    stubFetch(new Response('', { status: 502 }));
    await expect(createJob('Tides')).rejects.toThrow(new ApiError(API_UNREACHABLE));
  });

  it('falls back to the status code when the error has no usable detail', async () => {
    stubFetch(Response.json({ detail: [{ msg: 'field required' }] }, { status: 422 }));
    await expect(createJob('')).rejects.toThrow('The API answered with error 422.');
  });

  it('builds file URLs under the job', () => {
    expect(fileUrl('abc', 'assemble/final.mp4')).toBe('/api/jobs/abc/files/assemble/final.mp4');
  });
});

describe('followJob', () => {
  it('opens the job event stream and passes on step and job events', () => {
    const { events, source } = follow();
    expect(source.url).toBe('/api/jobs/abc/events');
    source.emit('step', step);
    source.emit('job', { status: 'running', video: null });
    expect(events).toEqual([
      { type: 'step', step },
      { type: 'job', status: 'running', video: null },
    ]);
    expect(source.readyState).not.toBe(FakeEventSource.CLOSED);
  });

  it('closes the stream after the final job event', () => {
    const { events, source, onLost } = follow();
    source.emit('job', { status: 'done', video: 'assemble/final.mp4' });
    expect(events).toEqual([{ type: 'job', status: 'done', video: 'assemble/final.mp4' }]);
    expect(source.readyState).toBe(FakeEventSource.CLOSED);
    expect(onLost).not.toHaveBeenCalled();
  });

  it('reports a lost stream only when the browser gives up reconnecting', () => {
    const { source, onLost } = follow();
    source.dispatchEvent(new Event('error'));
    expect(onLost).not.toHaveBeenCalled();
    source.readyState = FakeEventSource.CLOSED;
    source.dispatchEvent(new Event('error'));
    expect(onLost).toHaveBeenCalledOnce();
  });

  it('stops following when the returned function is called', () => {
    const { stop, source } = follow();
    stop();
    expect(source.readyState).toBe(FakeEventSource.CLOSED);
  });
});
