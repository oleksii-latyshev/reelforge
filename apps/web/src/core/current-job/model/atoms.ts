import { Effect, Stream } from 'effect';
import { Atom } from 'effect/reactivity';
import { type ApiFailure, isFinal, type Job } from '@/core/api';
import { JobEvents } from '@/core/job-events';
import { jobErrorMessage } from '../helpers/job-error-message';
import {
  applyJobEvent,
  type CurrentJob,
  forgetFailure,
  NEW_VIDEO,
  noteFailure,
  noteJobFailure,
  replaceJob,
  showing,
} from '../helpers/job-state';
import { JobsService, type NewBatch, type NewJob } from '../services/jobs-service';
import { RECENT_JOBS } from './recent-jobs';
import { runtime } from './runtime';

const stateAtom = Atom.keepAlive(Atom.make<CurrentJob>(NEW_VIDEO));

const followedIdAtom = Atom.make((get) => {
  const state = get(stateAtom);
  return state.kind === 'job' && !isFinal(state.job.status) ? state.job.id : null;
});

function follow(jobId: string) {
  return Effect.gen(function* () {
    const events = yield* JobEvents;
    yield* events.follow(jobId).pipe(
      Stream.runForEach((event) =>
        Atom.update(stateAtom, (state) => applyJobEvent(state, jobId, event)),
      ),
      Effect.catch((failure) =>
        Atom.update(stateAtom, (state) => noteJobFailure(state, jobId, failure)),
      ),
    );
  });
}

const followAtom = runtime.atom((get) => {
  const jobId = get(followedIdAtom);
  return jobId === null ? Effect.void : follow(jobId);
});

export const currentJobAtom = Atom.make((get) => {
  get.mount(followAtom);
  return get(stateAtom);
});

export const noticeAtom = Atom.make((get) => {
  const state = get(currentJobAtom);
  if (state.kind === 'loading' || state.failure === null) return null;
  return jobErrorMessage(state.failure);
});

export const newVideoAtom = Atom.writable(
  () => null,
  (context, _: null) => context.set(stateAtom, NEW_VIDEO),
);

export const openJobAtom = Atom.keepAlive(
  runtime.fn(
    Effect.fn('openJob')(function* (jobId: string) {
      const jobs = yield* JobsService;
      yield* Atom.set(stateAtom, { kind: 'loading' });
      yield* jobs.get(jobId).pipe(
        Effect.matchEffect({
          onFailure: (failure) => Atom.set(stateAtom, { kind: 'form', failure }),
          onSuccess: (job) => Atom.set(stateAtom, showing(job)),
        }),
      );
    }),
  ),
);

export const createJobAtom = Atom.keepAlive(
  runtime.fn(
    Effect.fn('createJob')(function* (request: NewJob & { readonly onCreated: () => void }) {
      const jobs = yield* JobsService;
      yield* jobs.create(request).pipe(
        Effect.matchEffect({
          onFailure: (failure) => Atom.update(stateAtom, (state) => noteFailure(state, failure)),
          onSuccess: (job) =>
            Effect.sync(request.onCreated).pipe(Effect.andThen(Atom.set(stateAtom, showing(job)))),
        }),
      );
    }),
  ),
);

export const createBatchAtom = Atom.keepAlive(
  runtime.fn(
    Effect.fn('createBatch')(function* (
      request: NewBatch & { readonly onQueued: (count: number) => void },
    ) {
      const jobs = yield* JobsService;
      yield* Atom.update(stateAtom, forgetFailure);
      yield* jobs.createBatch(request).pipe(
        Effect.matchEffect({
          onFailure: (failure) => Atom.update(stateAtom, (state) => noteFailure(state, failure)),
          onSuccess: (queued) => Effect.sync(() => request.onQueued(queued.length)),
        }),
      );
    }),
    { reactivityKeys: [RECENT_JOBS] },
  ),
);

function replacing<R>(jobId: string, change: Effect.Effect<Job, ApiFailure, R>) {
  return change.pipe(
    Effect.matchEffect({
      onFailure: (failure) =>
        Atom.update(stateAtom, (state) => noteJobFailure(state, jobId, failure)),
      onSuccess: (job) => Atom.update(stateAtom, (state) => replaceJob(state, job)),
    }),
  );
}

export const retryJobAtom = Atom.keepAlive(
  runtime.fn(
    Effect.fn('retryJob')(function* (jobId: string) {
      const jobs = yield* JobsService;
      yield* replacing(jobId, jobs.retry(jobId));
    }),
  ),
);

export const approveScriptAtom = Atom.keepAlive(
  runtime.fn(
    Effect.fn('approveScript')(function* (jobId: string) {
      const jobs = yield* JobsService;
      yield* replacing(jobId, jobs.approve(jobId));
    }),
  ),
);

export const regenerateSceneAtom = Atom.keepAlive(
  runtime.fn(
    Effect.fn('regenerateScene')(function* (change: {
      readonly jobId: string;
      readonly scene: number;
      readonly imagePrompt: string;
    }) {
      const jobs = yield* JobsService;
      yield* replacing(
        change.jobId,
        jobs.regenerate(change.jobId, change.scene, change.imagePrompt),
      );
    }),
  ),
);

export const rerunStepAtom = Atom.keepAlive(
  runtime.fn(
    Effect.fn('rerunStep')(function* (change: { readonly jobId: string; readonly step: string }) {
      const jobs = yield* JobsService;
      yield* replacing(change.jobId, jobs.rerun(change.jobId, change.step));
    }),
  ),
);
