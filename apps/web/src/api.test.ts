import { afterEach, describe, expect, it, mock } from 'bun:test';
import {
  API_UNREACHABLE,
  ApiError,
  createJob,
  fileUrl,
  followJob,
  getJob,
  getWorkflow,
  type Job,
  type JobEvent,
  keyframeUrl,
  regenerateScene,
  retryJob,
  type Scene,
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
  round: null,
};
const scene: Scene = {
  number: 2,
  narration: 'The moon pulls the sea.',
  image_prompt: 'a moon over the sea',
  keyframe: 'keyframes/scene-02.png',
  keyframe_version: 1735000000123,
};
const job: Job = {
  id: 'abc',
  topic: 'Tides',
  status: 'queued',
  steps: [step],
  scenes: [],
  video: null,
};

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

const realFetch = globalThis.fetch;
const realEventSource = globalThis.EventSource;

function stubFetch(response: Response | Error) {
  const fetch = mock((_path: string, _init?: RequestInit) =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
  return fetch;
}

function follow() {
  globalThis.EventSource = FakeEventSource as unknown as typeof EventSource;
  const events: JobEvent[] = [];
  const onLost = mock();
  const stop = followJob('abc', (event) => events.push(event), onLost);
  const source = FakeEventSource.last;
  if (!source) throw new Error('followJob opened no EventSource');
  return { events, onLost, stop, source };
}

afterEach(() => {
  globalThis.fetch = realFetch;
  globalThis.EventSource = realEventSource;
});

describe('keyframeUrl', () => {
  it('appends the version so a redrawn keyframe is fetched again', () => {
    expect(keyframeUrl('abc', scene)).toBe(
      '/api/jobs/abc/files/keyframes/scene-02.png?v=1735000000123',
    );
  });

  it('is null until the keyframe is drawn', () => {
    expect(keyframeUrl('abc', { ...scene, keyframe: null, keyframe_version: null })).toBeNull();
  });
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

  it('sends the workflow only when it is given one', async () => {
    const fetch = stubFetch(Response.json(job, { status: 201 }));
    const workflow = { version: 1, name: 'Mine', nodes: [], edges: [], notes: [] };
    await createJob('Tides', workflow);
    expect(fetch).toHaveBeenCalledWith(
      '/api/jobs',
      expect.objectContaining({ body: JSON.stringify({ topic: 'Tides', workflow }) }),
    );
  });

  it('gets and retries a job by its id', async () => {
    const fetch = stubFetch(Response.json(job));
    await getJob('a b');
    expect(fetch).toHaveBeenLastCalledWith('/api/jobs/a%20b', undefined);
    const retried = stubFetch(Response.json(job, { status: 202 }));
    await retryJob('abc');
    expect(retried).toHaveBeenLastCalledWith('/api/jobs/abc/retry', {
      method: 'POST',
    });
  });

  it('regenerates a scene with an edited prompt, or with no body for a new variant', async () => {
    const fetch = stubFetch(Response.json(job, { status: 202 }));
    await regenerateScene('abc', 2, 'a lit reef');
    expect(fetch).toHaveBeenLastCalledWith('/api/jobs/abc/scenes/2/regenerate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_prompt: 'a lit reef' }),
    });
    const redrawn = stubFetch(Response.json(job, { status: 202 }));
    await regenerateScene('abc', 3);
    expect(redrawn).toHaveBeenLastCalledWith('/api/jobs/abc/scenes/3/regenerate', {
      method: 'POST',
    });
  });

  it('gets the workflow of a job, or the first template without one', async () => {
    const workflow = { version: 1, name: 'Explainer reel', nodes: [], edges: [], notes: [] };
    const fetch = stubFetch(Response.json(workflow));
    await expect(getWorkflow('a b')).resolves.toEqual(workflow);
    expect(fetch).toHaveBeenCalledWith('/api/jobs/a%20b/workflow', undefined);
    stubFetch(Response.json([{ id: 'explainer-reel', workflow }]));
    await expect(getWorkflow(null)).resolves.toEqual(workflow);
    stubFetch(Response.json([]));
    await expect(getWorkflow(null)).rejects.toThrow(ApiError);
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

  it('shows the message of an ApiError body', async () => {
    const message = "Another workflow is called 'Reel'. Choose another name.";
    stubFetch(Response.json({ code: 'workflow_name_taken', message }, { status: 409 }));
    await expect(getJob('abc')).rejects.toThrow(new ApiError(message));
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
  it('opens the job event stream and passes on step, scene and job events', () => {
    const { events, source } = follow();
    expect(source.url).toBe('/api/jobs/abc/events');
    source.emit('step', step);
    source.emit('scene', scene);
    source.emit('job', { status: 'running', video: null });
    expect(events).toEqual([
      { type: 'step', step },
      { type: 'scene', scene },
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
