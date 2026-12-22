import { Context, Effect, Layer, Schema } from 'effect';
import {
  Api,
  type ApiFailure,
  DraftSchema,
  type NodeType,
  NodeTypeSchema,
  requestJson,
  TemplateSchema,
  type WorkflowCheck,
  WorkflowCheckSchema,
} from '@/core/api';
import type { Workflow } from '../types';
import { toNodeType, toWorkflow } from './wire';

export type Template = { readonly id: string; readonly workflow: Workflow };

type WorkflowServiceShape = {
  readonly templates: Effect.Effect<readonly Template[], ApiFailure>;
  readonly nodeTypes: Effect.Effect<readonly NodeType[], ApiFailure>;
  readonly jobWorkflow: (jobId: string) => Effect.Effect<Workflow, ApiFailure>;
  readonly check: (workflow: Workflow) => Effect.Effect<WorkflowCheck, ApiFailure>;
  readonly importFile: (file: Blob) => Effect.Effect<Workflow, ApiFailure>;
};

export class WorkflowService extends Context.Service<WorkflowService, WorkflowServiceShape>()(
  'core/workflow-draft/WorkflowService',
) {
  static readonly layer = Layer.effect(
    WorkflowService,
    Effect.gen(function* () {
      const api = yield* Api;
      return {
        templates: Effect.suspend(() =>
          requestJson(
            api,
            { method: 'GET', path: '/api/workflows/templates' },
            Schema.Array(TemplateSchema),
          ),
        ).pipe(
          Effect.map((templates) =>
            templates.map(({ id, workflow }) => ({ id, workflow: toWorkflow(workflow) })),
          ),
        ),
        nodeTypes: Effect.suspend(() =>
          requestJson(api, { method: 'GET', path: '/api/nodes' }, Schema.Array(NodeTypeSchema)),
        ).pipe(Effect.flatMap((types) => Effect.forEach(types, toNodeType))),
        jobWorkflow: (jobId) =>
          requestJson(
            api,
            { method: 'GET', path: `/api/jobs/${encodeURIComponent(jobId)}/workflow` },
            DraftSchema,
          ).pipe(Effect.map(toWorkflow)),
        check: (workflow) =>
          requestJson(
            api,
            { method: 'POST', path: '/api/workflows/check', body: workflow },
            WorkflowCheckSchema,
          ),
        importFile: (file) =>
          requestJson(
            api,
            { method: 'POST', path: '/api/workflows/import', file },
            DraftSchema,
          ).pipe(Effect.map(toWorkflow)),
      };
    }),
  );
}
