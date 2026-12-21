// Dev-only stand-in for the job endpoints (`bun run dev:mock`), following the contract in
// docs/architecture/overview.md › HTTP and SSE API. A topic containing "fail" makes the voice step
// fail once, so the error and Retry can be clicked through. The finished video is a 4-second test
// pattern rendered with ffmpeg. Keyframes are generated SVG pictures that appear one by one while
// the keyframes step runs; regenerating a scene redraws only that scene, in a new colour.

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { isFinal, type Job, type JobStatus, type Step, type Workflow } from '../src/api.js';
import { critiqueFile, firstRound, nextRound, RESUMES, startStatus } from './mock-critic.js';
import { readBody, send, sendError, sendNoJob, write } from './mock-http.js';
import { keyframeSvg, renderTestVideo } from './mock-media.js';
import { refusal } from './mock-regenerate.js';
import { savedWorkflows } from './mock-saved.js';
import { stepsOf, workflowRoute } from './mock-workflow.js';

const TICK_MS = 300;
const SCENES = 6;
const SCENE_STEPS = new Set(['keyframes', 'depth', 'voice', 'subtitles', 'motion']);
const KEYFRAME_FILE = /^keyframes\/scene-(\d\d)\.png$/;
const VOICE_ERROR =
  'Kokoro could not load its voice model. Run uv sync --extra local and press Retry.';

type MockJob = {
  job: Job;
  /** As posted; undefined for the default one. */
  workflow: Workflow | undefined;
  failOnce: boolean;
  streams: Set<ServerResponse>;
  timer: NodeJS.Timeout | null;
  ticks: number;
  versions: number;
};

const EMPTY_TOPIC = 'The topic is empty. Enter a topic and try again.';

export function mockApi(): Plugin {
  const jobs = new Map<string, MockJob>();
  const saved = savedWorkflows();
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

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const path = new URL(req.url ?? '/', 'http://mock').pathname;
    const [, resource, id, ...rest] = path.split('/');
    if (resource === 'jobs' && !id && req.method === 'POST') return create(req, res);
    if (resource === 'workflows' && id !== 'templates') return saved(id, req, res);
    const mock = resource === 'jobs' && id ? jobs.get(id) : undefined;
    const workflow = workflowRoute(path, mock?.job, mock?.workflow);
    if (workflow) {
      return send(res, 200, workflow);
    }
    if (mock) return jobRoute(mock, req, res, rest);
    sendNoJob(res);
  }

  async function jobRoute(
    mock: MockJob,
    req: IncomingMessage,
    res: ServerResponse,
    [action, ...file]: string[],
  ): Promise<void> {
    if (!action && req.method === 'GET') send(res, 200, mock.job);
    else if (action === 'events') openStream(mock, res);
    else if (req.method === 'POST' && (action === 'retry' || action === 'review')) {
      resume(mock, res, RESUMES[action]);
    } else if (action === 'scenes' && file[1] === 'regenerate' && req.method === 'POST') {
      await regenerate(mock, Number(file[0]), req, res);
    } else if (action === 'files') await sendFile(mock, file.join('/'), res);
    else sendError(res, 404, 'job_file_not_found', 'This file does not exist.');
  }

  async function sendFile(mock: MockJob, file: string, res: ServerResponse): Promise<void> {
    const answer = critiqueFile(mock.job, mock.workflow, file);
    if (file === mock.job.video) await sendVideo(res);
    else if (KEYFRAME_FILE.test(file)) sendKeyframe(mock, file, res);
    else if (answer) send(res, 200, answer);
    else sendError(res, 404, 'job_file_not_found', 'This file does not exist.');
  }

  async function create(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = JSON.parse(await readBody(req)) as { topic?: unknown; workflow?: Workflow };
    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    if (!topic) {
      return sendError(res, 422, 'request_not_valid', EMPTY_TOPIC);
    }
    const mock = newJob(topic, body.workflow);
    jobs.set(mock.job.id, mock);
    run(mock);
    send(res, 201, mock.job);
  }

  /** Retries a failed job, or approves a waiting job's script: its review then finishes. */
  function resume(mock: MockJob, res: ServerResponse, from: 'failed' | 'waiting'): void {
    if (mock.job.status !== from) {
      const detail = from === 'failed' ? 'a failed job can be retried' : 'a waiting job approved';
      const code = from === 'failed' ? 'job_not_retryable' : 'job_not_awaiting_review';
      sendError(res, 409, code, `Only ${detail}.`);
      return;
    }
    mock.job.status = 'queued';
    for (const step of mock.job.steps.filter(({ status }) => status === from)) {
      const status = from === 'waiting' ? 'running' : 'pending';
      Object.assign(step, { status, error: null, scenes_done: 0 });
    }
    run(mock);
    send(res, 202, mock.job);
  }

  async function regenerate(
    mock: MockJob,
    number: number,
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    const { job } = mock;
    const body = JSON.parse(await readBody(req)) as { image_prompt?: unknown };
    const prompt = typeof body.image_prompt === 'string' ? body.image_prompt.trim() : null;
    const refused = refusal(job, number, body.image_prompt, prompt);
    if (refused) return sendError(res, refused.status, refused.code, refused.message);
    const scene = job.scenes[number - 1];
    if (!scene) return;
    if (prompt) scene.image_prompt = prompt;
    Object.assign(scene, { keyframe: null, keyframe_version: null });
    job.status = 'queued';
    job.video = null;
    for (const step of job.steps.filter((candidate) => candidate.name !== 'script')) {
      Object.assign(step, {
        status: 'pending',
        scenes_done: 0,
        seconds: null,
        peak_memory_mb: null,
        error: null,
      });
    }
    run(mock);
    send(res, 202, job);
  }

  function newJob(topic: string, workflow: Workflow | undefined): MockJob {
    const steps: Step[] = stepsOf(workflow).map(({ id, type }) => ({
      name: id,
      status: 'pending',
      scenes_done: 0,
      scenes_total: SCENE_STEPS.has(type) ? SCENES : null,
      seconds: null,
      peak_memory_mb: null,
      error: null,
      round: firstRound(workflow, id),
    }));
    const job: Job = {
      id: crypto.randomUUID().slice(0, 8),
      topic,
      status: 'queued',
      steps,
      scenes: [],
      video: null,
    };
    return {
      job,
      workflow,
      failOnce: topic.toLowerCase().includes('fail'),
      streams: new Set(),
      timer: null,
      ticks: 0,
      versions: 0,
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
    for (const again of nextRound(job, mock.workflow, step)) push(mock, 'step', again);
    if (step.name === 'script' && step.status === 'done') writeScript(mock);
    if (step.name === 'keyframes') drawKeyframe(mock, step.scenes_done);
    if (step.status === 'failed' || step.status === 'waiting') setJob(mock, step.status);
  }

  function writeScript(mock: MockJob): void {
    mock.job.scenes = Array.from({ length: SCENES }, (_, index) => ({
      number: index + 1,
      narration: `Narration of scene ${index + 1}, about ${mock.job.topic}.`,
      image_prompt: `A small orange octopus, scene ${index + 1} of ${mock.job.topic}`,
      keyframe: null,
      keyframe_version: null,
    }));
    for (const scene of mock.job.scenes) push(mock, 'scene', scene);
  }

  /** Draws scene `number` if it has no keyframe, like the pipeline skipping the ones it has. */
  function drawKeyframe(mock: MockJob, number: number): void {
    const scene = mock.job.scenes[number - 1];
    if (!scene || scene.keyframe !== null) return;
    mock.versions += 1;
    scene.keyframe = `keyframes/scene-${String(number).padStart(2, '0')}.png`;
    scene.keyframe_version = Date.now() + mock.versions;
    push(mock, 'scene', scene);
  }

  function sendKeyframe(mock: MockJob, file: string, res: ServerResponse): void {
    const number = Number(KEYFRAME_FILE.exec(file)?.[1]);
    const scene = mock.job.scenes[number - 1];
    if (!scene || scene.keyframe === null) {
      sendError(res, 404, 'job_file_not_found', 'This file does not exist.');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'max-age=3600' });
    res.end(keyframeSvg(scene));
  }

  function advance(mock: MockJob, step: Step): void {
    if (step.status === 'pending') {
      step.status = startStatus(mock.workflow, step.name);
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
    if (isFinal(status)) {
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
    for (const scene of mock.job.scenes) write(res, 'scene', scene);
    write(res, 'job', { status: mock.job.status, video: mock.job.video });
    if (isFinal(mock.job.status)) {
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
