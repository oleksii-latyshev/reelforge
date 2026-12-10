// Dev-only stand-in for the job endpoints (`bun run dev:mock`), following the contract in
// docs/architecture/overview.md › HTTP and SSE API. A topic containing "fail" makes the voice step
// fail once, so the error and Retry can be clicked through. The finished video is a 4-second test
// pattern rendered with ffmpeg.

import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Plugin } from 'vite';
import { type Job, type JobStatus, STEP_NAMES, type Step } from '../src/api.js';

const TICK_MS = 300;
const SCENES = 6;
const SCENE_STEPS = new Set(['keyframes', 'depth', 'voice', 'subtitles', 'motion']);
const VOICE_ERROR =
  'Kokoro could not load its voice model. Run uv sync --extra local and press Retry.';

type MockJob = {
  job: Job;
  failOnce: boolean;
  streams: Set<ServerResponse>;
  timer: NodeJS.Timeout | null;
  ticks: number;
};

export function mockApi(): Plugin {
  const jobs = new Map<string, MockJob>();
  let video: Promise<Buffer> | null = null;

  return {
    name: 'reelforge-mock-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api', (req, res, next) => {
        handle(req, res).catch((error: unknown) => {
          server.config.logger.error(String(error));
          next(error);
        });
      });
    },
  };

  function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const path = new URL(req.url ?? '/', 'http://mock').pathname;
    const [, resource, id, ...rest] = path.split('/');
    if (resource === 'jobs' && !id && req.method === 'POST') return create(req, res);
    const mock = resource === 'jobs' && id ? jobs.get(id) : undefined;
    if (mock) return jobRoute(mock, req, res, rest);
    send(res, 404, {
      detail: 'This job does not exist. It may be from before the mock restarted.',
    });
    return Promise.resolve();
  }

  async function jobRoute(
    mock: MockJob,
    req: IncomingMessage,
    res: ServerResponse,
    [action, ...file]: string[],
  ): Promise<void> {
    if (!action && req.method === 'GET') send(res, 200, mock.job);
    else if (action === 'events') openStream(mock, res);
    else if (action === 'retry' && req.method === 'POST') retry(mock, res);
    else if (action === 'files' && file.join('/') === mock.job.video) await sendVideo(res);
    else send(res, 404, { detail: 'Not found.' });
  }

  async function create(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = JSON.parse(await readBody(req)) as { topic?: unknown };
    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    if (!topic) {
      return send(res, 422, { detail: 'The topic is empty. Enter a topic and try again.' });
    }
    const mock = newJob(topic);
    jobs.set(mock.job.id, mock);
    run(mock);
    send(res, 201, mock.job);
  }

  function retry(mock: MockJob, res: ServerResponse): void {
    if (mock.job.status !== 'failed') {
      send(res, 409, { detail: 'Only a failed job can be retried.' });
      return;
    }
    mock.job.status = 'queued';
    for (const step of mock.job.steps) {
      if (step.status === 'failed') {
        Object.assign(step, { status: 'pending', error: null, scenes_done: 0 });
      }
    }
    run(mock);
    send(res, 202, mock.job);
  }

  function newJob(topic: string): MockJob {
    const steps: Step[] = STEP_NAMES.map((name) => ({
      name,
      status: 'pending',
      scenes_done: 0,
      scenes_total: SCENE_STEPS.has(name) ? SCENES : null,
      seconds: null,
      peak_memory_mb: null,
      error: null,
    }));
    const job: Job = {
      id: crypto.randomUUID().slice(0, 8),
      topic,
      status: 'queued',
      steps,
      video: null,
    };
    return {
      job,
      failOnce: topic.toLowerCase().includes('fail'),
      streams: new Set(),
      timer: null,
      ticks: 0,
    };
  }

  /** Advances the job one scene per tick and pushes every change to open streams. */
  function run(mock: MockJob): void {
    mock.ticks = 0;
    mock.timer = setInterval(() => tick(mock), TICK_MS);
  }

  function tick(mock: MockJob): void {
    const { job } = mock;
    mock.ticks += 1;
    if (job.status === 'queued') {
      setJob(mock, 'running');
      return;
    }

    const step = job.steps.find(
      (candidate) => candidate.status === 'pending' || candidate.status === 'running',
    );
    if (!step) {
      job.video = 'assemble/final.mp4';
      setJob(mock, 'done');
      return;
    }
    advance(mock, step);
    push(mock, 'step', step);
    if (step.status === 'failed') setJob(mock, 'failed');
  }

  function advance(mock: MockJob, step: Step): void {
    if (step.status === 'pending') {
      step.status = 'running';
      mock.ticks = 0;
    } else if (step.name === 'voice' && mock.failOnce && step.scenes_done === 2) {
      mock.failOnce = false;
      Object.assign(step, { status: 'failed', error: VOICE_ERROR });
    } else if (step.scenes_total !== null && step.scenes_done < step.scenes_total) {
      step.scenes_done += 1;
    } else if (step.scenes_total !== null || mock.ticks >= 4) {
      Object.assign(step, {
        status: 'done',
        seconds: mock.ticks * 7.5,
        peak_memory_mb: step.name === 'keyframes' ? 10854 : 1900,
      });
    }
  }

  function setJob(mock: MockJob, status: JobStatus): void {
    mock.job.status = status;
    push(mock, 'job', { status, video: mock.job.video });
    if (status === 'done' || status === 'failed') {
      if (mock.timer) clearInterval(mock.timer);
      for (const stream of mock.streams) stream.end();
      mock.streams.clear();
    }
  }

  function openStream(mock: MockJob, res: ServerResponse): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    for (const step of mock.job.steps) write(res, 'step', step);
    write(res, 'job', { status: mock.job.status, video: mock.job.video });
    if (mock.job.status === 'done' || mock.job.status === 'failed') {
      res.end();
      return;
    }
    mock.streams.add(res);
    res.on('close', () => mock.streams.delete(res));
  }

  function push(mock: MockJob, event: string, data: unknown): void {
    for (const stream of mock.streams) write(stream, event, data);
  }

  async function sendVideo(res: ServerResponse): Promise<void> {
    video ??= renderTestVideo();
    const bytes = await video;
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': bytes.length });
    res.end(bytes);
  }
}

async function renderTestVideo(): Promise<Buffer> {
  const output = join(tmpdir(), 'reelforge-mock-final.mp4');
  await promisify(execFile)('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=540x960:rate=30:duration=4',
    '-pix_fmt',
    'yuv420p',
    output,
  ]);
  return readFile(output);
}

function write(res: ServerResponse, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string> {
  let body = '';
  for await (const chunk of req) body += String(chunk);
  return body || '{}';
}
