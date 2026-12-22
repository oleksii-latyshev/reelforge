// The workflow half of the API client; jobs are in core. Shapes follow docs/architecture/overview.md › HTTP and SSE API.

import { API_NOT_RUNNING, apiErrorMessage, isApiFailure } from '@/core/api';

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

/** An error whose message is safe to show: what happened and one way forward. */
export class ApiError extends Error {
  override name = 'ApiError';
}

/** The text to show for any error: the API's own line, or a generic one for a bug in the page. */
export function messageOf(error: unknown): string {
  if (isApiFailure(error)) return apiErrorMessage(error);
  return error instanceof ApiError
    ? error.message
    : 'Something went wrong in the page. Reload it and try again.';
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

/** The workflow in a file, once the API has checked it; an error says what is wrong with it. */
export function readWorkflowFile(file: Blob): Promise<Workflow> {
  return request('/api/workflows/import', { method: 'POST', body: file });
}

export function getNodeTypes(): Promise<NodeType[]> {
  return request('/api/nodes');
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
    throw new ApiError(API_NOT_RUNNING);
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
  if (response.status >= 502 && response.status <= 504) return API_NOT_RUNNING;
  return `The API answered with error ${response.status}. Check its terminal output and try again.`;
}
