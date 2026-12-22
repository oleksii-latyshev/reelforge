import { Effect, Layer } from 'effect';
import { type Atom, AtomRegistry, Reactivity } from 'effect/reactivity';
import { Api, type ApiRequest, type ApiResponse, ApiUnreachable, type Job } from '@/core/api';
import { BrowserFiles, ClipboardRefused } from '@/core/browser-files';
import { JobEvents } from '@/core/job-events';
import { fakeSources } from '@/core/job-events/tests/fakes';
import { defaultWorkflow, nodeTypes } from '../../../../dev/mock-workflow';
import { runtime as jobRuntime } from '../../current-job/model/runtime';
import { JobsService } from '../../current-job/services/jobs-service';
import { actionAtom } from '../model/action';
import { checkAtom } from '../model/check';
import { loadedAtom } from '../model/draft';
import { draftRuntime } from '../model/runtime';
import { sourceReadyAtom } from '../model/source';
import { addressedAtom, leavingAtom } from '../model/state';
import { SavedWorkflowsService } from '../services/saved-workflows-service';
import { WorkflowService } from '../services/workflow-service';
import type { Workflow } from '../types';

export type Reply = { readonly status: number; readonly body: unknown } | 'down';

export function workflowNamed(name: string): Workflow {
  return { ...defaultWorkflow(), name };
}

export function aSaved(id: string, name: string) {
  return { id, name, updated_at: '2026-01-01T00:00:00Z', workflow: workflowNamed(name) };
}

function aJob(overrides: Partial<Job> = {}): Job {
  return {
    id: 'abc',
    topic: 'Tides',
    status: 'done',
    steps: [],
    scenes: [],
    video: null,
    ...overrides,
  };
}

export const NO_PROBLEMS = {
  problems: [],
  peak: null,
  limit_gb: 11,
  unmeasured: [],
  unused: [],
};

export function ok(body: unknown): Reply {
  return { status: 200, body };
}

export function refused(status: number, code: string, message: string): Reply {
  return { status, body: { code, message } };
}

const TEMPLATES = [
  { id: 'explainer-reel', workflow: defaultWorkflow() },
  { id: 'with-critic', workflow: workflowNamed('Explainer with critic') },
];

function usual({ method, path, body }: ApiRequest): Reply {
  if (path === '/api/workflows/templates') return ok(TEMPLATES);
  if (path === '/api/nodes') return ok(nodeTypes);
  if (path === '/api/workflows/check') return ok(NO_PROBLEMS);
  if (path === '/api/workflows' && method === 'GET') return ok([]);
  if (method === 'POST' || method === 'PUT') {
    const draft = body as Workflow;
    return ok({ id: 'saved-1', name: draft.name, updated_at: 'now', workflow: draft });
  }
  const saved = /^\/api\/workflows\/([^/]+)$/.exec(path)?.[1];
  if (saved) return ok(aSaved(saved, saved));
  if (path.startsWith('/api/jobs/') && path.endsWith('/workflow')) {
    return ok(workflowNamed('Of the job'));
  }
  if (path.startsWith('/api/jobs')) return ok(aJob());
  return { status: 404, body: { code: 'job_not_found', message: 'Gone.' } };
}

function respond(reply: Reply): Effect.Effect<ApiResponse, ApiUnreachable> {
  if (reply === 'down') return Effect.fail(new ApiUnreachable({ status: null }));
  return Effect.succeed({ status: reply.status, text: JSON.stringify(reply.body) });
}

type Held = { readonly matches: (request: ApiRequest) => boolean; readonly reply: Promise<Reply> };

export function makeDraft(
  answer: (request: ApiRequest) => Reply | undefined = () => undefined,
  options: { readonly isClipboardRefused?: boolean; readonly addressed?: string } = {},
) {
  const requests: ApiRequest[] = [];
  const copied: string[] = [];
  const downloads: { name: string; text: string }[] = [];
  const held: Held[] = [];

  const api = Layer.succeed(Api, {
    request: (request) =>
      Effect.suspend(() => {
        requests.push(request);
        const index = held.findIndex(({ matches }) => matches(request));
        const [waiting] = index < 0 ? [] : held.splice(index, 1);
        if (waiting) return Effect.promise(() => waiting.reply).pipe(Effect.flatMap(respond));
        return respond(answer(request) ?? usual(request));
      }),
  });
  const files = Layer.succeed(BrowserFiles, {
    copyText: (text) =>
      options.isClipboardRefused
        ? Effect.fail(new ClipboardRefused({ cause: 'denied' }))
        : Effect.sync(() => {
            copied.push(text);
          }),
    download: (file) =>
      Effect.sync(() => {
        downloads.push(file);
      }),
  });
  const events = JobEvents.layer.pipe(Layer.provide(fakeSources().layer));
  const edges = Layer.mergeAll(api, files, events);
  const reactivity = Reactivity.layer;
  const registry = AtomRegistry.make({
    initialValues: [
      [
        jobRuntime.layer,
        JobsService.layer.pipe(Layer.provideMerge(edges), Layer.provideMerge(reactivity)),
      ],
      [
        draftRuntime.layer,
        Layer.mergeAll(WorkflowService.layer, SavedWorkflowsService.layer).pipe(
          Layer.provideMerge(edges),
          Layer.provideMerge(reactivity),
        ),
      ],
    ],
  });
  registry.set(addressedAtom, options.addressed ?? null);
  for (const atom of [loadedAtom, checkAtom, leavingAtom, sourceReadyAtom]) {
    registry.mount(atom as Atom.Atom<unknown>);
  }
  for (const place of ['name', 'dialog', 'leave'] as const) registry.mount(actionAtom(place));

  function hold(matches: Held['matches']): (reply: Reply) => void {
    const { promise, resolve } = Promise.withResolvers<Reply>();
    held.push({ matches, reply: promise });
    return resolve;
  }

  function sent(method: ApiRequest['method'], path: string) {
    return requests.filter((request) => request.method === method && request.path === path);
  }

  return { registry, requests, sent, hold, copied, downloads };
}

export function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 15));
}
