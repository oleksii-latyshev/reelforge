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

export type StepStatus = 'pending' | 'running' | 'waiting' | 'done' | 'failed' | 'skipped';
export type JobStatus = 'queued' | 'running' | 'waiting' | 'done' | 'failed';

export type Step = {
  /** The node's id in the job's workflow; one of STEP_NAMES in the default one. */
  name: string;
  status: StepStatus;
  scenes_done: number;
  scenes_total: number | null;
  seconds: number | null;
  peak_memory_mb: number | null;
  error: string | null;
  /** In a critic loop: the round running or, once it ended, how many rounds ran. */
  round: number | null;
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

/** A port's name and the kind of files it carries (`Script`, `Images`, …). */
type Ports = Record<string, string>;

export type Provider = {
  id: string;
  title: string;
  local: boolean;
  /** The environment variable a cloud provider needs. */
  key: string | null;
  available: boolean;
  /** Called for real; a cloud provider that is not was only tested on recorded responses. */
  live: boolean;
};

type ParamSchema = {
  default?: unknown;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  /** On a style: the whole prompt it goes into, with `{character}`, `{scene}` and `{style}`. */
  prompt?: string;
};

export type NodeType = {
  type: string;
  title: string;
  description: string;
  inputs: Ports;
  outputs: Ports;
  /** Inputs that only a loop's arrow back from a critic feeds. */
  loop_inputs: Ports;
  /** JSON Schema of the step's settings. */
  params: { properties?: Record<string, ParamSchema | undefined> };
  providers: Provider[];
  /** JSON Schema of an agent's answer; null for a step that is not an agent. */
  answer: Record<string, unknown> | null;
};

export type WorkflowNode = {
  id: string;
  type: string;
  params: Record<string, unknown>;
  position: { x: number; y: number };
};

/** From an output port to an input port, each written `node.port`. */
export type WorkflowEdge = { from: string; to: string; max_rounds: number | null };

/** Text on the canvas; a run never reads it. */
export type Note = { id: string; text: string; position: { x: number; y: number } };

export type Workflow = {
  version: number;
  name: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  notes: Note[];
};

/** A workflow the user saved, as the list shows it; `updated_at` is UTC, ISO 8601. */
export type SavedSummary = { id: string; name: string; updated_at: string };
export type SavedWorkflow = SavedSummary & { workflow: Workflow };

/** What a run would meet, found without running it. */
export type WorkflowCheck = {
  /** `port` is set on an input of `node` that nothing is joined to. */
  problems: { message: string; node: string | null; port: string | null }[];
  /** The heaviest measured step, or null when none is measured. */
  peak: { node: string; gb: number } | null;
  limit_gb: number;
  /** Steps whose memory was never measured. */
  unmeasured: string[];
  /** Steps that run although nothing uses their result. */
  unused: string[];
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

/** Whether the worker is done with the job for now: finished, or waiting for a review. */
export function isFinal(status: JobStatus): boolean {
  return status === 'done' || status === 'failed' || status === 'waiting';
}

/** Starts a job with the given workflow or, with null, the API's default one. */
export function createJob(topic: string, workflow: Workflow | null = null): Promise<Job> {
  return sendJson('POST', '/api/jobs', workflow ? { topic, workflow } : { topic });
}

export function getJob(id: string): Promise<Job> {
  return request(`/api/jobs/${encodeURIComponent(id)}`);
}

export type Template = { id: string; workflow: Workflow };

/** The built-in workflows; the first is the default one that a new video runs. */
export function getTemplates(): Promise<Template[]> {
  return request('/api/workflows/templates');
}

/** The workflow a job runs or, without a job, the default one that a new video runs. */
export async function getWorkflow(jobId: string | null): Promise<Workflow> {
  if (jobId !== null) return request(`/api/jobs/${encodeURIComponent(jobId)}/workflow`);
  const standard = (await getTemplates())[0];
  if (!standard) throw new ApiError('The API has no workflow template. Update it and try again.');
  return standard.workflow;
}

export function checkWorkflow(workflow: Workflow): Promise<WorkflowCheck> {
  return sendJson('POST', '/api/workflows/check', workflow);
}

export function listSaved(): Promise<SavedSummary[]> {
  return request('/api/workflows');
}

export function getSaved(id: string): Promise<SavedWorkflow> {
  return request(`/api/workflows/${encodeURIComponent(id)}`);
}

/** Saves a new workflow; a name that is taken comes back with a number. */
export function addSaved(workflow: Workflow): Promise<SavedWorkflow> {
  return sendJson('POST', '/api/workflows', workflow);
}

export function replaceSaved(id: string, workflow: Workflow): Promise<SavedWorkflow> {
  return sendJson('PUT', `/api/workflows/${encodeURIComponent(id)}`, workflow);
}

export function deleteSaved(id: string): Promise<void> {
  return request(`/api/workflows/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** The workflow in a file, once the API has checked it; an error says what is wrong with it. */
export function readWorkflowFile(file: Blob): Promise<Workflow> {
  return request('/api/workflows/import', { method: 'POST', body: file });
}

export function getNodeTypes(): Promise<NodeType[]> {
  return request('/api/nodes');
}

/** Approves the script of a job that waits at a Review step, so the job goes on. */
export function approveScript(id: string): Promise<Job> {
  return request(`/api/jobs/${encodeURIComponent(id)}/review`, { method: 'POST' });
}

export function retryJob(id: string): Promise<Job> {
  return request(`/api/jobs/${encodeURIComponent(id)}/retry`, { method: 'POST' });
}

/** Regenerates one scene, with an edited image prompt or, without one, as a new variant. */
export function regenerateScene(id: string, number: number, imagePrompt?: string): Promise<Job> {
  const path = `/api/jobs/${encodeURIComponent(id)}/scenes/${number}/regenerate`;
  if (imagePrompt === undefined) return request(path, { method: 'POST' });
  return sendJson('POST', path, { image_prompt: imagePrompt });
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

function sendJson<T>(method: 'POST' | 'PUT', path: string, body: unknown): Promise<T> {
  const headers = { 'Content-Type': 'application/json' };
  return request(path, { method, headers, body: JSON.stringify(body) });
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError(API_UNREACHABLE);
  }
  if (!response.ok) throw new ApiError(await errorMessage(response));
  return (response.status === 204 ? undefined : await response.json()) as T;
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === 'object' && body !== null) {
      const { message, detail } = body as { message?: unknown; detail?: unknown };
      const text = message ?? detail;
      if (typeof text === 'string' && text.length > 0) return text;
    }
  } catch {
    // Not JSON: fall through to the generic messages.
  }
  // A proxy with no API behind it answers 502–504 without a detail.
  if (response.status >= 502 && response.status <= 504) return API_UNREACHABLE;
  return `The API answered with error ${response.status}. Check its terminal output and try again.`;
}
