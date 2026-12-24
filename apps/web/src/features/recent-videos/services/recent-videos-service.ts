import { Context, Effect, Layer, Schema } from 'effect';
import { Api, type ApiFailure, type JobSummary, JobSummarySchema, requestJson } from '@/core/api';

const RECENT_LIMIT = 20;

type RecentVideosServiceShape = {
  readonly list: Effect.Effect<readonly JobSummary[], ApiFailure>;
};

export class RecentVideosService extends Context.Service<
  RecentVideosService,
  RecentVideosServiceShape
>()('features/recent-videos/RecentVideosService') {
  static readonly layer = Layer.effect(
    RecentVideosService,
    Effect.gen(function* () {
      const api = yield* Api;
      return {
        list: requestJson(
          api,
          { method: 'GET', path: `/api/jobs?limit=${RECENT_LIMIT}` },
          Schema.Array(JobSummarySchema),
        ),
      };
    }),
  );
}
