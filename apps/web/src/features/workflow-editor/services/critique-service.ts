import { Context, Effect, Layer, type Schema } from 'effect';
import { Api, type ApiFailure, fileUrl, requestJson } from '@/core/api';
import { AnswerSchema, type Critique, LoopResultSchema } from './critique-schemas';

type CritiqueServiceShape = {
  readonly read: (
    jobId: string,
    nodeId: string,
    isLooped: boolean,
  ) => Effect.Effect<Critique, ApiFailure>;
};

export class CritiqueService extends Context.Service<CritiqueService, CritiqueServiceShape>()(
  'features/workflow-editor/CritiqueService',
) {
  static readonly layer = Layer.effect(
    CritiqueService,
    Effect.gen(function* () {
      const api = yield* Api;
      function file<A>(jobId: string, path: string, schema: Schema.Decoder<A>) {
        return requestJson(api, { method: 'GET', path: fileUrl(jobId, path) }, schema);
      }
      return {
        read: (jobId, nodeId, isLooped) => {
          const answer = file(jobId, `${nodeId}/answer.json`, AnswerSchema);
          if (!isLooped) return answer;
          return Effect.all([answer, file(jobId, `${nodeId}/loop.json`, LoopResultSchema)], {
            concurrency: 'unbounded',
          }).pipe(Effect.map(([scored, loop]) => ({ ...scored, loop })));
        },
      };
    }),
  );
}
