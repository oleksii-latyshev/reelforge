import { Context, Effect, Layer, Schema } from 'effect';
import { Reactivity } from 'effect/reactivity';
import {
  Api,
  type ApiFailure,
  type Draft,
  requestJson,
  requestUnit,
  type SavedWorkflow,
  SavedWorkflowSchema,
  type SavedWorkflowSummary,
  SavedWorkflowSummarySchema,
} from '@/core/api';

type SavedWorkflowsServiceShape = {
  readonly list: Effect.Effect<readonly SavedWorkflowSummary[], ApiFailure>;
  readonly get: (savedId: string) => Effect.Effect<SavedWorkflow, ApiFailure>;
  readonly add: (draft: Draft) => Effect.Effect<SavedWorkflow, ApiFailure>;
  readonly replace: (savedId: string, draft: Draft) => Effect.Effect<SavedWorkflow, ApiFailure>;
  readonly remove: (savedId: string) => Effect.Effect<void, ApiFailure>;
};

export const SAVED_WORKFLOWS = ['saved-workflows'];

function pathOf(savedId: string): string {
  return `/api/workflows/${encodeURIComponent(savedId)}`;
}

export class SavedWorkflowsService extends Context.Service<
  SavedWorkflowsService,
  SavedWorkflowsServiceShape
>()('core/workflow-draft/SavedWorkflowsService') {
  static readonly layer = Layer.effect(
    SavedWorkflowsService,
    Effect.gen(function* () {
      const api = yield* Api;
      const reactivity = yield* Reactivity.Reactivity;
      function changing<A, E>(effect: Effect.Effect<A, E>) {
        return reactivity.mutation(SAVED_WORKFLOWS, effect);
      }
      return {
        list: Effect.suspend(() =>
          requestJson(
            api,
            { method: 'GET', path: '/api/workflows' },
            Schema.Array(SavedWorkflowSummarySchema),
          ),
        ),
        get: (savedId) =>
          requestJson(api, { method: 'GET', path: pathOf(savedId) }, SavedWorkflowSchema),
        add: (draft) =>
          changing(
            requestJson(
              api,
              { method: 'POST', path: '/api/workflows', body: draft },
              SavedWorkflowSchema,
            ),
          ),
        replace: (savedId, draft) =>
          changing(
            requestJson(
              api,
              { method: 'PUT', path: pathOf(savedId), body: draft },
              SavedWorkflowSchema,
            ),
          ),
        remove: (savedId) =>
          changing(requestUnit(api, { method: 'DELETE', path: pathOf(savedId) })),
      };
    }),
  );
}
