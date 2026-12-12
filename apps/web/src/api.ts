// The only module that talks to the API. Shapes follow docs/architecture/overview.md › HTTP and SSE API.

export const STEP_NAMES = [
  'script',
  'keyframes',
  'depth',
  'voice',
  'subtitles',
  'motion',
  'assemble',
] as const;

export type StepName = (typeof STEP_NAMES)[number];
export type StepStatus = 'pending' | 'running' | 'done' | 'failed' | 'skipped';
export type JobStatus = 'queued' | 'running' | 'done' | 'failed';

export type Step = {
  name: StepName;
  status: StepStatus;
  scenes_done: number;
  scenes_total: number | null;
  seconds: number | null;
  peak_memory_mb: number | null;
  error: string | null;
};

export type Scene = {
  number: number;
  narration: string;
  image_prompt: string;
  /** Path under `files/`, or null while the keyframe is not drawn. */
  keyframe: string | null;
  /** Changes whenever the keyframe is rewritten; null with no keyframe. */
  keyframe_version: number | null;
};

export type Job = {
  id: string;
  topic: string;
  status: JobStatus;
  steps: Step[];
  scenes: Scene[];
  video: string | null;
};

export type JobEvent =
  | { type: 'step'; step: Step }
  | { type: 'scene'; scene: Scene }
  | { type: 'job'; status: JobStatus; video: string | null };

export const API_UNREACHABLE =
  'The Reelforge API is not running. Start it with bun run dev and try again.';
export const STREAM_LOST =
  'Lost the connection to the API. Check that it is running, then reload the page.';

/** An error whose message is safe to show: what happened and one way forward. */
export class ApiError extends Error {
  override name = 'ApiError';
}

export function isFinal(status: JobStatus): boolean {
  return status === 'done' || status === 'failed';
}

export function createJob(topic: string): Promise<Job> {
  return request('/api/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic }),
  });
}

export function getJob(id: string): Promise<Job> {
  return request(`/api/jobs/${encodeURIComponent(id)}`);
}

export function retryJob(id: string): Promise<Job> {
  return request(`/api/jobs/${encodeURIComponent(id)}/retry`, { method: 'POST' });
}

/** Regenerates one scene, with an edited image prompt or, without one, as a new variant. */
export function regenerateScene(id: string, number: number, imagePrompt?: string): Promise<Job> {
  const path = `/api/jobs/${encodeURIComponent(id)}/scenes/${number}/regenerate`;
  if (imagePrompt === undefined) return request(path, { method: 'POST' });
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image_prompt: imagePrompt }),
  });
}

export function fileUrl(id: string, path: string): string {
  const parts = path.split('/').map(encodeURIComponent).join('/');
  return `/api/jobs/${encodeURIComponent(id)}/files/${parts}`;
}

/** The keyframe's URL with its version, so a redrawn keyframe is not served from the cache. */
export function keyframeUrl(id: string, scene: Scene): string | null {
  if (scene.keyframe === null) return null;
  const version = scene.keyframe_version === null ? '' : `?v=${scene.keyframe_version}`;
  return `${fileUrl(id, scene.keyframe)}${version}`;
}

/**
 * Follows a job's event stream until its final `job` event. The stream starts with the current
 * state, so following after a reload or a dropped connection catches up. Returns a stop function.
 */
export function followJob(
  id: string,
  onEvent: (event: JobEvent) => void,
  onLost: () => void,
): () => void {
  const source = new EventSource(`/api/jobs/${encodeURIComponent(id)}/events`);
  source.addEventListener('step', (message) => {
    const step = readData<Step>(message);
    if (step) onEvent({ type: 'step', step });
  });
  source.addEventListener('scene', (message) => {
    const scene = readData<Scene>(message);
    if (scene) onEvent({ type: 'scene', scene });
  });
  source.addEventListener('job', (message) => {
    const data = readData<{ status: JobStatus; video: string | null }>(message);
    if (!data) return;
    if (isFinal(data.status)) source.close();
    onEvent({ type: 'job', status: data.status, video: data.video });
  });
  source.addEventListener('error', () => {
    // EventSource reconnects by itself while CONNECTING; CLOSED means it gave up.
    if (source.readyState === EventSource.CLOSED) onLost();
  });
  return () => source.close();
}

function readData<T>(message: Event): T | null {
  if (!(message instanceof MessageEvent) || typeof message.data !== 'string') return null;
  return JSON.parse(message.data) as T;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError(API_UNREACHABLE);
  }
  if (!response.ok) throw new ApiError(await errorMessage(response));
  return (await response.json()) as T;
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === 'object' && body !== null && 'detail' in body) {
      const { detail } = body;
      if (typeof detail === 'string' && detail.length > 0) return detail;
    }
  } catch {
    // Not JSON: fall through to the generic messages.
  }
  // A proxy with no API behind it answers 502–504 without a detail.
  if (response.status >= 502 && response.status <= 504) return API_UNREACHABLE;
  return `The API answered with error ${response.status}. Check its terminal output and try again.`;
}
