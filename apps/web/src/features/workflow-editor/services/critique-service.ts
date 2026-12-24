import { Context, Effect, Layer, type Schema } from 'effect';
import { Api, type ApiFailure, fileUrl, requestJson } from '@/core/api';
import type { Judged } from '../helpers/finished-critics';
import {
  AnswerSchema,
  type Critique,
  FrameAnswerSchema,
  LoopResultSchema,
} from './critique-schemas';

type CritiqueServiceShape = {
  readonly read: (
    jobId: string,
    nodeId: string,
    judged: Judged,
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
        read: (jobId, nodeId, judged) => {
          const path = `${nodeId}/answer.json`;
          if (judged === 'frames') return file(jobId, path, FrameAnswerSchema);
          const answer = file(jobId, path, AnswerSchema);
          if (judged === 'script') return answer;
          return Effect.all([answer, file(jobId, `${nodeId}/loop.json`, LoopResultSchema)], {
            concurrency: 'unbounded',
          }).pipe(Effect.map(([scored, loop]) => ({ ...scored, loop })));
        },
      };
    }),
  );
}
