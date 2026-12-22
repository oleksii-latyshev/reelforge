import { Effect, Layer } from 'effect';
import { AtomRegistry, Reactivity } from 'effect/reactivity';
import { Api, type ApiRequest } from '@/core/api';
import { BrowserFiles, ClipboardRefused } from '@/core/browser-files';
import {
  actionAtom,
  draftRuntime,
  loadedAtom,
  SavedWorkflowsService,
  type Workflow,
  WorkflowService,
} from '@/core/workflow-draft';
import { defaultWorkflow, nodeTypes } from '../../../../dev/mock-workflow';

export type Reply = { readonly status: number; readonly body: unknown };

export function workflowNamed(name: string): Workflow {
  return { ...defaultWorkflow(), name };
}

export function ok(body: unknown): Reply {
  return { status: 200, body };
}

const TEMPLATES = [
  { id: 'explainer-reel', workflow: defaultWorkflow() },
  { id: 'with-critic', workflow: workflowNamed('Explainer with critic') },
];

const NO_PROBLEMS = { problems: [], peak: null, limit_gb: 11, unmeasured: [], unused: [] };

function usual(request: ApiRequest): Reply {
  if (request.path === '/api/workflows/templates') return ok(TEMPLATES);
  if (request.path === '/api/nodes') return ok(nodeTypes);
  if (request.path === '/api/workflows/check') return ok(NO_PROBLEMS);
  return { status: 404, body: { code: 'saved_workflow_not_found', message: 'Gone.' } };
}

type Held = { readonly matches: (request: ApiRequest) => boolean; readonly reply: Promise<Reply> };

export function makeDraft(
  answer: (request: ApiRequest) => Reply | undefined = () => undefined,
  options: { readonly isClipboardRefused?: boolean } = {},
) {
  const requests: ApiRequest[] = [];
  const copied: string[] = [];
  const downloads: { name: string; text: string }[] = [];
  const held: Held[] = [];

  function respond(reply: Reply) {
    return { status: reply.status, text: JSON.stringify(reply.body) };
  }

  const api = Layer.succeed(Api, {
    request: (request) =>
      Effect.suspend(() => {
        requests.push(request);
        const index = held.findIndex(({ matches }) => matches(request));
        const [waiting] = index < 0 ? [] : held.splice(index, 1);
        if (waiting) return Effect.promise(() => waiting.reply).pipe(Effect.map(respond));
        return Effect.succeed(respond(answer(request) ?? usual(request)));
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
  const registry = AtomRegistry.make({
    initialValues: [
      [
        draftRuntime.layer,
        Layer.mergeAll(WorkflowService.layer, SavedWorkflowsService.layer).pipe(
          Layer.provideMerge(Layer.mergeAll(api, files)),
          Layer.provideMerge(Reactivity.layer),
        ),
      ],
    ],
  });
  registry.mount(loadedAtom);
  registry.mount(actionAtom('dialog'));

  function hold(matches: Held['matches']): (reply: Reply) => void {
    const { promise, resolve } = Promise.withResolvers<Reply>();
    held.push({ matches, reply: promise });
    return resolve;
  }

  function sent(method: ApiRequest['method'], path: string) {
    return requests.filter((request) => request.method === method && request.path === path);
  }

  return { registry, sent, hold, copied, downloads };
}

export function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 15));
}
