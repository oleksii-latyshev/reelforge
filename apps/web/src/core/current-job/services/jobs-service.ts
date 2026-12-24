import { Context, Effect, Layer, Schema } from 'effect';
import {
  Api,
  type ApiFailure,
  type Draft,
  type Job,
  JobSchema,
  type JobSummary,
  JobSummarySchema,
  requestJson,
} from '@/core/api';

export type NewJob = { readonly topic: string; readonly workflow: Draft | null };
export type NewBatch = { readonly topics: readonly string[]; readonly workflow: Draft | null };

type JobsServiceShape = {
  readonly get: (jobId: string) => Effect.Effect<Job, ApiFailure>;
  readonly create: (job: NewJob) => Effect.Effect<Job, ApiFailure>;
  readonly createBatch: (batch: NewBatch) => Effect.Effect<readonly JobSummary[], ApiFailure>;
  readonly retry: (jobId: string) => Effect.Effect<Job, ApiFailure>;
  readonly rerun: (jobId: string, step: string) => Effect.Effect<Job, ApiFailure>;
  readonly approve: (jobId: string) => Effect.Effect<Job, ApiFailure>;
  readonly regenerate: (
    jobId: string,
    scene: number,
    imagePrompt?: string,
  ) => Effect.Effect<Job, ApiFailure>;
};

function pathOf(jobId: string): string {
  return `/api/jobs/${encodeURIComponent(jobId)}`;
}

export class JobsService extends Context.Service<JobsService, JobsServiceShape>()(
  'core/current-job/JobsService',
) {
  static readonly layer = Layer.effect(
    JobsService,
    Effect.gen(function* () {
      const api = yield* Api;
      function send(method: 'GET' | 'POST', path: string, body?: unknown) {
        return requestJson(api, { method, path, body }, JobSchema);
      }
      return {
        get: (jobId) => send('GET', pathOf(jobId)),
        create: ({ topic, workflow }) =>
          send('POST', '/api/jobs', workflow ? { topic, workflow } : { topic }),
        createBatch: ({ topics, workflow }) =>
          requestJson(
            api,
            {
              method: 'POST',
              path: '/api/jobs/batch',
              body: workflow ? { topics, workflow } : { topics },
            },
            Schema.Array(JobSummarySchema),
          ),
        rerun: (jobId, step) =>
          send('POST', `${pathOf(jobId)}/steps/${encodeURIComponent(step)}/rerun`),
        retry: (jobId) => send('POST', `${pathOf(jobId)}/retry`),
        approve: (jobId) => send('POST', `${pathOf(jobId)}/review`),
        regenerate: (jobId, scene, imagePrompt) =>
          send(
            'POST',
            `${pathOf(jobId)}/scenes/${scene}/regenerate`,
            imagePrompt === undefined ? undefined : { image_prompt: imagePrompt },
          ),
      };
    }),
  );
}
