import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  JobModel as Job,
  JobSummary,
  StepModel as Step,
} from '../src/core/api/bindings/openapi';
import type { Workflow } from '../src/core/workflow-draft/types';
import { firstRound } from './mock-critic.js';
import { readBody, send, sendError } from './mock-http.js';
import { stepsOf } from './mock-workflow.js';

export const SCENES = 6;
const CREATED_AT = '2026-01-01T00:00:00Z';
const SCENE_STEPS = new Set(['keyframes', 'depth', 'voice', 'subtitles', 'motion']);

export type MockJob = {
  job: Job;
  workflow: Workflow | undefined;
  failOnce: boolean;
  streams: Set<ServerResponse>;
  timer: NodeJS.Timeout | null;
  ticks: number;
  versions: number;
};

type Queue = {
  jobs: ReadonlyMap<string, { job: Job }>;
  queue: (topic: string, workflow: Workflow | undefined) => Job;
};

export function batchRoutes({ jobs, queue }: Queue) {
  return {
    list(res: ServerResponse): void {
      const newestFirst = [...jobs.values()].reverse();
      send(
        res,
        200,
        newestFirst.map(({ job }) => summaryOf(job)),
      );
    },
    async create(req: IncomingMessage, res: ServerResponse): Promise<void> {
      const body = JSON.parse(await readBody(req)) as { topics: string[]; workflow?: Workflow };
      send(
        res,
        201,
        body.topics.map((topic) => summaryOf(queue(topic, body.workflow))),
      );
    },
  };
}

export function rerun(job: Job, name: string, res: ServerResponse): boolean {
  if (job.status !== 'done' && job.status !== 'failed') {
    sendError(res, 409, 'job_still_running', 'The video is still being made.');
    return false;
  }
  if (!startOverFrom(job, name)) {
    sendError(res, 404, 'step_not_found', 'This job has no such step.');
    return false;
  }
  send(res, 202, job);
  return true;
}

function summaryOf({ id, topic, status, video }: Job): JobSummary {
  return { id, topic, status, video, created_at: CREATED_AT };
}

function startOverFrom(job: Job, name: string): boolean {
  const from = job.steps.findIndex((step) => step.name === name);
  if (from === -1) return false;
  for (const step of job.steps.slice(from)) {
    Object.assign(step, {
      status: 'pending',
      scenes_done: 0,
      seconds: null,
      peak_memory_mb: null,
      error: null,
    });
  }
  if (name === 'script') job.scenes = [];
  job.status = 'queued';
  job.video = null;
  return true;
}

export function newJob(topic: string, workflow: Workflow | undefined): MockJob {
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
