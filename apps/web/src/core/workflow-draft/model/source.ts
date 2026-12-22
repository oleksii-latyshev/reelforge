import { Cause, Effect, Result } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { currentJobAtom } from '@/core/current-job';
import { type DraftFailure, NoBuiltInWorkflow } from '../errors';
import { SavedWorkflowsService } from '../services/saved-workflows-service';
import { toSaved } from '../services/wire';
import { WorkflowService } from '../services/workflow-service';
import { draftRuntime } from './runtime';
import { addressedAtom, savedAtom } from './state';

const draftJobIdAtom = Atom.make((get) => {
  const view = get(currentJobAtom);
  if (view.kind === 'loading') return undefined;
  return view.kind === 'job' ? view.job.id : null;
});

export const jobTopicAtom = Atom.make((get) => {
  const view = get(currentJobAtom);
  return view.kind === 'job' ? view.job.topic : null;
});

const load = Effect.fn('loadDraftSource')(function* (
  jobId: string | null,
  addressed: string | null,
) {
  const workflows = yield* WorkflowService;
  const saved = yield* SavedWorkflowsService;
  const [templates, types, job, opened] = yield* Effect.all(
    [
      workflows.templates,
      workflows.nodeTypes,
      jobId === null ? Effect.succeed(null) : workflows.jobWorkflow(jobId),
      addressed === null ? Effect.succeed(null) : Effect.result(saved.get(addressed)),
    ],
    { concurrency: 'unbounded' },
  );
  const [standard] = templates;
  if (!standard) return yield* new NoBuiltInWorkflow();
  if (opened && Result.isSuccess(opened)) yield* Atom.set(savedAtom, toSaved(opened.success));
  yield* Atom.set(addressedAtom, null);
  const problem =
    opened && Result.isFailure(opened) && jobId === null ? Cause.fail(opened.failure) : null;
  return { jobId, types, builtIn: standard.workflow, job, problem };
});

const sourceAtom = Atom.keepAlive(
  draftRuntime.atom((get) => {
    const jobId = get(draftJobIdAtom);
    return jobId === undefined ? Effect.never : load(jobId, get.once(addressedAtom));
  }),
);

export const sourceReadyAtom = Atom.make((get) => {
  const result = get(sourceAtom);
  if (result.waiting || !AsyncResult.isSuccess(result)) return null;
  return result.value.jobId === get(draftJobIdAtom) ? result.value : null;
});

export const sourceErrorAtom = Atom.make((get): Cause.Cause<DraftFailure> | null => {
  const result = get(sourceAtom);
  if (result.waiting) return null;
  if (AsyncResult.isFailure(result)) return result.cause;
  return AsyncResult.isSuccess(result) ? result.value.problem : null;
});
