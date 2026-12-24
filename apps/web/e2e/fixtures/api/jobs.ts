import type { ServerResponse } from 'node:http';
import type {
  BatchRequest,
  JobModel,
  JobRequest,
  JobSummary,
  SceneModel,
  StepModel,
  Workflow,
} from '../../../src/core/api/bindings/openapi';
import { aJob, aWorkflow, stepsOf, VIDEO } from '../../data/builders';
import { type Call, json, parsed, type Reply, refusal } from './http';

type Entry = {
  job: JobModel;
  workflow: Workflow;
  files: Map<string, unknown>;
  streams: Set<ServerResponse>;
  lost: boolean;
};

export type Regeneration = { id: string; scene: number; body: unknown };

const CREATED_AT = '2026-01-01T00:00:00Z';
const FINAL = ['done', 'failed', 'waiting'];
const RECONNECT_MS = 100;
const KEYFRAME =
  '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="16"><rect width="9" height="16"/></svg>';
const VIDEO_BYTES = Buffer.from('not a real video');

function send(stream: ServerResponse, event: string, data: unknown): void {
  stream.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function summaryOf({ id, topic, status, video }: JobModel): JobSummary {
  return { id, topic, status, video, created_at: CREATED_AT };
}

function noJob(): Reply {
  return refusal(404, 'job_not_found', 'This job does not exist. Start a new video.');
}

export class FakeJobs {
  readonly requests: JobRequest[] = [];
  readonly retried: string[] = [];
  readonly approved: string[] = [];
  readonly rerun: string[] = [];
  readonly batches: BatchRequest[] = [];
  readonly regenerated: Regeneration[] = [];
  readonly #entries = new Map<string, Entry>();

  add(job: JobModel, workflow: Workflow = aWorkflow()): JobModel {
    const entry = { job, workflow, files: new Map(), streams: new Set<ServerResponse>() };
    this.#entries.set(job.id, { ...entry, lost: false });
    return job;
  }

  get latest(): string {
    const id = [...this.#entries.keys()].at(-1);
    if (!id) throw new Error('No job was created');
    return id;
  }

  putFile(id: string, path: string, value: unknown): void {
    this.#entry(id).files.set(path, value);
  }

  step(id: string, name: string, change: Partial<StepModel>): void {
    const { job, streams } = this.#entry(id);
    const step = job.steps.find((candidate) => candidate.name === name);
    if (!step) throw new Error(`Job ${id} has no step ${name}`);
    Object.assign(step, change);
    if (step.status === 'running') job.status = 'running';
    for (const stream of streams) send(stream, 'step', step);
  }

  scene(id: string, scene: SceneModel): void {
    const { job, streams } = this.#entry(id);
    const others = job.scenes.filter(({ number }) => number !== scene.number);
    job.scenes = [...others, scene].sort((a, b) => a.number - b.number);
    for (const stream of streams) send(stream, 'scene', scene);
  }

  status(id: string, status: JobModel['status'], video: string | null = null): void {
    const { job, streams } = this.#entry(id);
    Object.assign(job, { status, video });
    for (const stream of streams) send(stream, 'job', { status, video });
    if (!FINAL.includes(status)) return;
    for (const stream of streams) stream.end();
    streams.clear();
  }

  fail(id: string, name: string, error: string): void {
    this.step(id, name, { status: 'failed', error });
    this.status(id, 'failed');
  }

  finish(id: string): void {
    for (const { name } of this.#entry(id).job.steps) {
      this.step(id, name, { status: 'done', seconds: 30, peak_memory_mb: 1900 });
    }
    this.status(id, 'done', VIDEO);
  }

  following(id: string): number {
    return this.#entry(id).streams.size;
  }

  loseStream(id: string): void {
    this.#entry(id).lost = true;
    this.dropStream(id);
  }

  dropStream(id: string): void {
    const entry = this.#entry(id);
    for (const stream of entry.streams) stream.end(`retry: ${RECONNECT_MS}\n\n`);
    entry.streams.clear();
  }

  stream(id: string, response: ServerResponse): Reply | null {
    const entry = this.#entries.get(id);
    if (!entry || entry.lost) return noJob();
    response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    response.flushHeaders();
    for (const step of entry.job.steps) send(response, 'step', step);
    for (const scene of entry.job.scenes) send(response, 'scene', scene);
    send(response, 'job', { status: entry.job.status, video: entry.job.video });
    if (FINAL.includes(entry.job.status)) response.end();
    else {
      entry.streams.add(response);
      response.on('close', () => entry.streams.delete(response));
    }
    return null;
  }

  handle(call: Call): Reply | null {
    const [, id, action, ...rest] = call.segments;
    if (!id) return call.method === 'POST' ? this.#create(call) : this.#list();
    if (id === 'batch' && call.method === 'POST') return this.#createBatch(call);
    const entry = this.#entries.get(id);
    if (!entry) return noJob();
    if (call.method === 'GET') return this.#read(entry, action, rest);
    return call.method === 'POST' ? this.#act(entry, action, rest, call) : null;
  }

  close(): void {
    for (const { streams } of this.#entries.values()) {
      for (const stream of streams) stream.end();
    }
  }

  #entry(id: string): Entry {
    const entry = this.#entries.get(id);
    if (!entry) throw new Error(`No job ${id}`);
    return entry;
  }

  #create(call: Call): Reply {
    const request = parsed(call) as JobRequest;
    this.requests.push(request);
    return json(201, this.#queue(request.topic, request.workflow as Workflow | undefined));
  }

  #createBatch(call: Call): Reply {
    const request = parsed(call) as BatchRequest;
    this.batches.push(request);
    const workflow = request.workflow as Workflow | undefined;
    return json(
      201,
      request.topics.map((topic) => summaryOf(this.#queue(topic, workflow))),
    );
  }

  #queue(topic: string, workflow: Workflow = aWorkflow()): JobModel {
    const id = `job-${this.#entries.size + 1}`;
    return this.add(aJob({ id, topic, steps: stepsOf(workflow) }), workflow);
  }

  #list(): Reply {
    const newestFirst = [...this.#entries.values()].reverse();
    return json(
      200,
      newestFirst.map(({ job }) => summaryOf(job)),
    );
  }

  #read(entry: Entry, action: string | undefined, rest: string[]): Reply | null {
    if (!action) return json(200, entry.job);
    if (action === 'workflow') return json(200, this.#workflowOf(entry));
    if (action === 'files') return this.#file(entry, rest.join('/'));
    return null;
  }

  #act(entry: Entry, action: string | undefined, rest: string[], call: Call): Reply | null {
    if (action === 'retry') return this.#retry(entry);
    if (action === 'steps' && rest[1] === 'rerun') return this.#rerunFrom(entry, rest[0] ?? '');
    if (action === 'review') return this.#approve(entry);
    if (action === 'scenes' && rest[1] === 'regenerate') {
      return this.#regenerate(entry, Number(rest[0]), call);
    }
    return null;
  }

  #workflowOf({ job, workflow }: Entry): Workflow {
    const nodes = workflow.nodes.map((node) =>
      node.type === 'topic' ? { ...node, params: { text: job.topic } } : node,
    );
    return { ...workflow, nodes };
  }

  #file({ job, files }: Entry, path: string): Reply {
    if (files.has(path)) return json(200, files.get(path));
    if (path === job.video) return { status: 200, type: 'video/mp4', body: VIDEO_BYTES };
    if (job.scenes.some(({ keyframe }) => keyframe === path)) {
      return { status: 200, type: 'image/svg+xml', body: KEYFRAME };
    }
    return refusal(404, 'job_file_not_found', 'This file does not exist.');
  }

  #retry({ job }: Entry): Reply {
    if (job.status !== 'failed') {
      return refusal(409, 'job_not_retryable', 'Only a failed job can be retried.');
    }
    this.retried.push(job.id);
    job.status = 'queued';
    for (const step of job.steps.filter(({ status }) => status === 'failed')) {
      Object.assign(step, { status: 'pending', error: null, scenes_done: 0 });
    }
    return json(202, job);
  }

  #rerunFrom({ job }: Entry, name: string): Reply {
    const from = job.steps.findIndex((step) => step.name === name);
    if (from === -1) return refusal(404, 'step_not_found', 'This job has no such step.');
    if (job.status !== 'done' && job.status !== 'failed') {
      return refusal(409, 'job_still_running', 'The video is still being made.');
    }
    this.rerun.push(name);
    Object.assign(job, { status: 'queued', video: null });
    for (const step of job.steps.slice(from)) {
      Object.assign(step, { status: 'pending', error: null, seconds: null, peak_memory_mb: null });
    }
    return json(202, job);
  }

  #approve({ job }: Entry): Reply {
    if (job.status !== 'waiting') {
      return refusal(409, 'job_not_awaiting_review', 'Only a waiting job can be approved.');
    }
    this.approved.push(job.id);
    job.status = 'queued';
    for (const step of job.steps.filter(({ status }) => status === 'waiting')) {
      step.status = 'pending';
    }
    return json(202, job);
  }

  #regenerate({ job }: Entry, scene: number, call: Call): Reply {
    this.regenerated.push({ id: job.id, scene, body: parsed(call) });
    job.status = 'queued';
    job.video = null;
    return json(202, job);
  }
}
